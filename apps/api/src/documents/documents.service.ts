import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DOCUMENT_EVENTS, type DocumentDto, type DocumentEvent } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { ClassesService } from '../classes/classes.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import type { UploadedFileInfo } from '../common/file-upload';
import { contentDisposition } from '../common/mime';
import { PrismaService } from '../common/prisma.service';
import { StorageService } from '../common/storage.service';
import type { Document, Visibility } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { DOCUMENT_EXT, INLINE_DOCUMENT_MIMES, sniffDocumentMime } from './doc-mime';

export interface UploadDocumentInput {
  courseId: string;
  sectionId?: string | null;
  title: string;
  visibility: Visibility;
}

export interface DocumentContent {
  stream: Readable;
  mime: string;
  size: number;
  disposition: string;
}

const NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài liệu này.');
const FORBIDDEN_READ = () => new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xem tài liệu này.');
const isStaff = (role: string) => role === 'ADMIN' || role === 'MODERATOR';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly classes: ClassesService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private emit(name: string, documentId: string) {
    this.events.emit(name, { documentId } satisfies DocumentEvent);
  }

  private async roleOf(userId: string): Promise<string | null> {
    return (await this.users.findById(userId))?.role ?? null;
  }

  private async canRead(userId: string, role: string, doc: Pick<Document, 'visibility' | 'sectionId' | 'removedAt'>): Promise<boolean> {
    if (doc.removedAt) return false;
    if (doc.visibility === 'COURSE') return true;
    if (isStaff(role)) return true;
    if (!doc.sectionId) return false;
    return (await this.classes.isSectionMember(userId, doc.sectionId)) || (await this.classes.isSectionLecturer(userId, doc.sectionId));
  }

  async canReadDocument(userId: string, documentId: string): Promise<boolean> {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    const role = await this.roleOf(userId);
    if (!doc || !role) return false;
    return this.canRead(userId, role, doc);
  }

  /** Thông tin để trợ lý AI nạp nội dung; không kiểm quyền. */
  async getIngestInfo(documentId: string): Promise<{ id: string; title: string; mime: string; storageKey: string; removed: boolean } | null> {
    const d = await this.prisma.document.findUnique({ where: { id: documentId }, select: { id: true, title: true, mime: true, storageKey: true, removedAt: true } });
    return d ? { id: d.id, title: d.title, mime: d.mime, storageKey: d.storageKey, removed: d.removedAt !== null } : null;
  }

  /** Mã các tài liệu chưa gỡ thuộc loại đọc được chữ (dùng nạp bù cho trợ lý AI). */
  async listActiveDocumentIds(mimes: string[]): Promise<string[]> {
    const rows = await this.prisma.document.findMany({ where: { removedAt: null, mime: { in: mimes } }, select: { id: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => r.id);
  }

  /** Thông tin tối thiểu cho hàng đợi báo cáo; không kiểm quyền. */
  async getDocumentBrief(documentId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) return null;
    const uploader = await this.users.findById(doc.uploaderId);
    return { id: doc.id, title: doc.title, uploaderId: doc.uploaderId, uploaderName: uploader?.name ?? null, removed: doc.removedAt !== null };
  }

  /** Tài liệu chưa gỡ, không thì 404; người không đọc được thì 403. */
  private async readable(userId: string, documentId: string): Promise<Document> {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.removedAt) throw NOT_FOUND();
    const role = await this.roleOf(userId);
    if (!role || !(await this.canRead(userId, role, doc))) throw FORBIDDEN_READ();
    return doc;
  }

  async uploadDocument(userId: string, input: UploadDocumentInput, file: Pick<UploadedFileInfo, 'buffer' | 'originalname'> | undefined): Promise<Document> {
    const title = (input.title ?? '').normalize('NFC').trim();
    if (!title) throw new AppError(422, 'VALIDATION', 'Hãy nhập tiêu đề tài liệu.');
    if (title.length > 200) throw new AppError(422, 'VALIDATION', 'Tiêu đề tối đa 200 ký tự.');
    if (input.visibility !== 'SECTION' && input.visibility !== 'COURSE') throw new AppError(422, 'VALIDATION', 'Phạm vi chia sẻ không hợp lệ.');
    if (!file || file.buffer.length === 0) throw new AppError(422, 'VALIDATION', 'Chưa chọn tệp để tải lên.');
    const sectionId = input.sectionId || null;
    if (!sectionId && input.visibility === 'SECTION') throw new AppError(422, 'VALIDATION', 'Tài liệu của lớp cần chọn lớp.');

    const role = await this.roleOf(userId);
    if (!role) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền tải tài liệu lên.');
    if (sectionId) {
      if ((await this.classes.courseIdOfSection(sectionId)) !== input.courseId) {
        throw new AppError(422, 'VALIDATION', 'Lớp không thuộc môn học này.');
      }
      const ok = (await this.classes.isSectionMember(userId, sectionId)) || (await this.classes.isSectionLecturer(userId, sectionId)) || isStaff(role);
      if (!ok) throw new AppError(403, 'FORBIDDEN', 'Bạn không thuộc lớp học phần này.');
    } else {
      await this.classes.getCourse(input.courseId);
      if (!isStaff(role) && !(await this.classes.isCourseLecturer(userId, input.courseId))) {
        throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của môn mới tải tài liệu lên cả môn.');
      }
    }

    if (sectionId && (await this.classes.getSectionBrief(sectionId)).status === 'ARCHIVED') {
      throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, không thể tải tài liệu lên');
    }

    const mime = await sniffDocumentMime(file.buffer);
    if (!mime) throw new AppError(422, 'VALIDATION', 'Loại tệp không được hỗ trợ');

    const storageKey = `documents/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mime);
    let doc: Document;
    try {
      doc = await this.prisma.document.create({
        data: { courseId: input.courseId, sectionId, uploaderId: userId, title, storageKey, mime, size: file.buffer.length, visibility: input.visibility },
      });
    } catch (e) {
      // Không để lại đối tượng mồ côi trong kho khi ghi CSDL lỗi.
      await this.storage.remove(storageKey).catch(() => undefined);
      throw e;
    }
    this.emit(DOCUMENT_EVENTS.uploaded, doc.id);
    return doc;
  }

  /**
   * Tài liệu của môn mà người dùng đọc được: mọi tài liệu COURSE cộng tài liệu SECTION của lớp họ thuộc.
   * Có `sectionId` thì chỉ lấy tài liệu của lớp đó và tài liệu COURSE.
   */
  async listForCourse(userId: string, courseId: string, sectionId?: string): Promise<{ items: DocumentDto[]; nextCursor: null }> {
    await this.classes.getCourse(courseId);
    const role = (await this.roleOf(userId)) ?? 'STUDENT';
    const rows = await this.prisma.document.findMany({
      where: { courseId, removedAt: null, ...(sectionId ? { OR: [{ visibility: 'COURSE' }, { sectionId }] } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { uploader: { select: { id: true, name: true } }, ratings: { select: { userId: true, stars: true } } },
    });
    const allowed = new Map<string, boolean>();
    const sectionLecturer = new Map<string, boolean>();
    const courseLecturer = await this.classes.isCourseLecturer(userId, courseId);
    const canManageAll = isStaff(role) || courseLecturer;
    const items: DocumentDto[] = [];
    for (const d of rows) {
      if (d.visibility === 'SECTION') {
        const key = d.sectionId ?? '';
        if (!allowed.has(key)) allowed.set(key, await this.canRead(userId, role, d));
        if (!allowed.get(key)) continue;
      }
      let canChangeVisibility = courseLecturer;
      if (d.sectionId) {
        if (!sectionLecturer.has(d.sectionId)) sectionLecturer.set(d.sectionId, await this.classes.isSectionLecturer(userId, d.sectionId));
        canChangeVisibility = sectionLecturer.get(d.sectionId) as boolean;
      }
      const stars = d.ratings.map((r) => r.stars);
      items.push({
        id: d.id,
        title: d.title,
        mime: d.mime,
        size: d.size,
        visibility: d.visibility,
        sectionId: d.sectionId,
        courseId: d.courseId,
        uploader: d.uploader,
        createdAt: d.createdAt.toISOString(),
        avgStars: stars.length ? Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10 : null,
        ratingCount: stars.length,
        myStars: d.ratings.find((r) => r.userId === userId)?.stars ?? null,
        canRemove: d.uploaderId === userId || canManageAll,
        canChangeVisibility,
      });
    }
    return { items, nextCursor: null };
  }

  async urlFor(userId: string, documentId: string): Promise<{ url: string }> {
    const doc = await this.readable(userId, documentId);
    return { url: `/api/documents/${doc.id}/content` };
  }

  async open(userId: string, documentId: string): Promise<DocumentContent> {
    const doc = await this.readable(userId, documentId);
    const ext = DOCUMENT_EXT[doc.mime];
    const name = ext && !doc.title.toLowerCase().endsWith(`.${ext}`) ? `${doc.title}.${ext}` : doc.title;
    return {
      stream: await this.storage.getStream(doc.storageKey),
      mime: doc.mime,
      size: doc.size,
      disposition: contentDisposition(INLINE_DOCUMENT_MIMES.has(doc.mime) ? 'inline' : 'attachment', name),
    };
  }

  /** Người đọc được tài liệu mới đánh giá; mỗi người một đánh giá, lần sau ghi đè. */
  async rate(userId: string, documentId: string, stars: number): Promise<{ avgStars: number; ratingCount: number }> {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new AppError(422, 'VALIDATION', 'Số sao phải là số nguyên từ 1 đến 5.');
    const doc = await this.readable(userId, documentId);
    if (doc.uploaderId === userId) throw new AppError(403, 'FORBIDDEN', 'Bạn không thể tự đánh giá tài liệu của mình.');
    await this.prisma.documentRating.upsert({
      where: { documentId_userId: { documentId, userId } },
      create: { documentId, userId, stars },
      update: { stars },
    });
    const agg = await this.prisma.documentRating.aggregate({ where: { documentId }, _avg: { stars: true }, _count: true });
    this.emit(DOCUMENT_EVENTS.rated, documentId);
    return { avgStars: Math.round((agg._avg.stars ?? stars) * 10) / 10, ratingCount: agg._count };
  }

  /** Tóm tắt đánh giá cho điểm uy tín: người tải, điểm trung bình (chưa làm tròn), số đánh giá, đã gỡ chưa. */
  async getRatingSummary(documentId: string): Promise<{ uploaderId: string; avg: number; count: number; removed: boolean } | null> {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId }, select: { uploaderId: true, removedAt: true } });
    if (!doc) return null;
    const agg = await this.prisma.documentRating.aggregate({ where: { documentId }, _avg: { stars: true }, _count: true });
    return { uploaderId: doc.uploaderId, avg: agg._avg.stars ?? 0, count: agg._count, removed: doc.removedAt !== null };
  }

  /** Giảng viên của lớp chứa tài liệu (hoặc của môn nếu tài liệu không gắn lớp). */
  private async isOwnerLecturer(userId: string, doc: Document): Promise<boolean> {
    return doc.sectionId ? this.classes.isSectionLecturer(userId, doc.sectionId) : this.classes.isCourseLecturer(userId, doc.courseId);
  }

  async setVisibility(actorId: string, documentId: string, visibility: Visibility): Promise<Document> {
    if (visibility !== 'SECTION' && visibility !== 'COURSE') throw new AppError(422, 'VALIDATION', 'Phạm vi chia sẻ không hợp lệ.');
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.removedAt) throw NOT_FOUND();
    if (visibility === 'SECTION' && !doc.sectionId) throw new AppError(422, 'VALIDATION', 'Tài liệu không gắn với lớp nào nên không thể giới hạn trong lớp.');
    if (!(await this.isOwnerLecturer(actorId, doc))) throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của lớp mới đổi được phạm vi chia sẻ.');
    return this.prisma.document.update({ where: { id: documentId }, data: { visibility } });
  }

  /** Người tải, giảng viên của một lớp thuộc môn, MODERATOR hoặc ADMIN. Gỡ mềm: đặt removedAt. */
  async removeDocument(actorId: string, documentId: string): Promise<void> {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.removedAt) throw NOT_FOUND();
    const role = await this.roleOf(actorId);
    const ok = doc.uploaderId === actorId || (role !== null && isStaff(role)) || (await this.classes.isCourseLecturer(actorId, doc.courseId));
    if (!ok) throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền gỡ tài liệu này.');
    await this.prisma.document.update({ where: { id: documentId }, data: { removedAt: this.clock.now() } });
    this.emit(DOCUMENT_EVENTS.removed, documentId);
  }
}
