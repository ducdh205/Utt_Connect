import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DOCUMENT_EVENTS, isStaff, type DocumentDto, type DocumentEvent } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { StorageService } from '../../config/storage.service';
import type { Document, Visibility } from '../../generated/prisma/client';
import { type UploadedFileInfo } from '../../middlewares/file-upload';
import {
  assertVisibility,
  documentInclude,
  documentTitle,
  toDocumentDto,
  type UploadDocumentInput,
} from '../../models/document.model';
import { unique } from '../../utils/collections';
import { DOCUMENT_EXT, INLINE_DOCUMENT_MIMES, sniffDocumentMime } from '../../utils/document-mime';
import { conflict, forbidden, invalid, notFound } from '../../utils/errors';
import { contentDisposition, type FileContent } from '../../utils/mime';
import { NEWEST_FIRST } from '../../utils/pagination';
import { requireScore, roundStars } from '../../utils/stars';
import { ClassesService } from '../classes/classes.service';
import { UsersService } from '../users/users.service';

/** Tài liệu môn học: phạm vi SECTION (chỉ lớp đó) hoặc COURSE (cả môn). "Gỡ" là gỡ mềm: ghi removedAt. */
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

  async uploadDocument(
    userId: string,
    input: UploadDocumentInput,
    file: Pick<UploadedFileInfo, 'buffer' | 'originalname'> | undefined,
  ): Promise<Document> {
    const { courseId, visibility } = input;
    const sectionId = input.sectionId || null;
    const title = documentTitle(input.title);
    assertVisibility(visibility);
    if (!file || file.buffer.length === 0) throw invalid('Chưa chọn tệp để tải lên.');
    if (!sectionId && visibility === 'SECTION') throw invalid('Tài liệu của lớp cần chọn lớp.');
    await this.assertCanUpload(userId, courseId, sectionId);

    const mime = await sniffDocumentMime(file.buffer);
    if (!mime) throw invalid('Loại tệp không được hỗ trợ');
    const storageKey = `documents/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, mime);
    const doc = await this.prisma.document
      .create({
        data: {
          courseId,
          sectionId,
          uploaderId: userId,
          title,
          storageKey,
          mime,
          size: file.buffer.length,
          visibility,
        },
      })
      .catch(async (e: unknown) => {
        // Không để lại đối tượng mồ côi trong kho khi ghi CSDL lỗi.
        await this.storage.remove(storageKey).catch(() => undefined);
        throw e;
      });
    this.emit(DOCUMENT_EVENTS.uploaded, doc.id);
    return doc;
  }

  /**
   * Tài liệu của môn mà người dùng đọc được: mọi tài liệu COURSE cộng tài liệu SECTION của lớp họ thuộc.
   * Có `sectionId` thì chỉ lấy tài liệu của lớp đó và tài liệu COURSE.
   */
  async listForCourse(
    userId: string,
    courseId: string,
    sectionId?: string,
  ): Promise<{ items: DocumentDto[]; nextCursor: null }> {
    await this.classes.getCourse(courseId);
    const rows = await this.prisma.document.findMany({
      where: {
        courseId,
        removedAt: null,
        ...(sectionId && { OR: [{ visibility: 'COURSE' as const }, { sectionId }] }),
      },
      orderBy: NEWEST_FIRST,
      include: documentInclude,
    });
    const staff = isStaff(await this.roleOf(userId));
    const teachesCourse = await this.classes.isCourseLecturer(userId, courseId);
    const sections = new Map<string, { member: boolean; lecturer: boolean }>();
    for (const id of unique(rows.flatMap((d) => d.sectionId ?? []))) {
      sections.set(id, {
        member: await this.classes.isSectionMember(userId, id),
        lecturer: await this.classes.isSectionLecturer(userId, id),
      });
    }

    const items = rows.flatMap((doc) => {
      const section = doc.sectionId ? sections.get(doc.sectionId) : undefined;
      if (doc.visibility !== 'COURSE' && !staff && !section?.member && !section?.lecturer) return [];
      return toDocumentDto(doc, userId, {
        canRemove: doc.uploaderId === userId || staff || teachesCourse,
        canChangeVisibility: section ? section.lecturer : teachesCourse,
      });
    });
    return { items, nextCursor: null };
  }

  async urlFor(userId: string, documentId: string): Promise<{ url: string }> {
    const doc = await this.requireReadable(userId, documentId);
    return { url: `/api/documents/${doc.id}/content` };
  }

  async open(userId: string, documentId: string): Promise<FileContent> {
    const { title, mime, size, storageKey } = await this.requireReadable(userId, documentId);
    const ext = DOCUMENT_EXT[mime];
    const name = ext && !title.toLowerCase().endsWith(`.${ext}`) ? `${title}.${ext}` : title;
    const disposition = contentDisposition(INLINE_DOCUMENT_MIMES.has(mime) ? 'inline' : 'attachment', name);
    return { stream: await this.storage.getStream(storageKey), mime, size, disposition };
  }

  /** Người đọc được tài liệu mới đánh giá; mỗi người một đánh giá, lần sau ghi đè. */
  async rate(userId: string, documentId: string, input: unknown): Promise<{ avgStars: number; ratingCount: number }> {
    const stars = requireScore(input, 'Số sao phải là số nguyên từ 1 đến 5.');
    const doc = await this.requireReadable(userId, documentId);
    if (doc.uploaderId === userId) throw forbidden('Bạn không thể tự đánh giá tài liệu của mình.');
    await this.prisma.documentRating.upsert({
      where: { documentId_userId: { documentId, userId } },
      create: { documentId, userId, stars },
      update: { stars },
    });
    const { _avg, _count } = await this.prisma.documentRating.aggregate({
      where: { documentId },
      _avg: { stars: true },
      _count: true,
    });
    this.emit(DOCUMENT_EVENTS.rated, documentId);
    return { avgStars: roundStars(_avg.stars ?? stars), ratingCount: _count };
  }

  /** Chỉ giảng viên của lớp chứa tài liệu (hoặc của môn nếu tài liệu không gắn lớp). */
  async setVisibility(actorId: string, documentId: string, visibility: Visibility): Promise<Document> {
    assertVisibility(visibility);
    const { sectionId, courseId } = await this.requireActive(documentId);
    if (visibility === 'SECTION' && !sectionId)
      throw invalid('Tài liệu không gắn với lớp nào nên không thể giới hạn trong lớp.');
    const allowed = sectionId
      ? await this.classes.isSectionLecturer(actorId, sectionId)
      : await this.classes.isCourseLecturer(actorId, courseId);
    if (!allowed) throw forbidden('Chỉ giảng viên của lớp mới đổi được phạm vi chia sẻ.');
    return this.prisma.document.update({ where: { id: documentId }, data: { visibility } });
  }

  /** Người tải, giảng viên của một lớp thuộc môn, MODERATOR hoặc ADMIN. */
  async removeDocument(actorId: string, documentId: string): Promise<void> {
    const doc = await this.requireActive(documentId);
    const allowed =
      doc.uploaderId === actorId ||
      isStaff(await this.roleOf(actorId)) ||
      (await this.classes.isCourseLecturer(actorId, doc.courseId));
    if (!allowed) throw forbidden('Bạn không có quyền gỡ tài liệu này.');
    await this.prisma.document.update({ where: { id: documentId }, data: { removedAt: this.clock.now() } });
    this.emit(DOCUMENT_EVENTS.removed, documentId);
  }

  /** Chưa gỡ, và: thuộc phạm vi COURSE, hoặc người đọc là nhân viên kiểm duyệt, sinh viên hay giảng viên của lớp. */
  async canReadDocument(userId: string, documentId: string): Promise<boolean> {
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, removedAt: null } });
    const role = await this.roleOf(userId);
    if (!doc || !role) return false;
    if (doc.visibility === 'COURSE' || isStaff(role)) return true;
    return !!doc.sectionId && this.belongsToSection(userId, doc.sectionId);
  }

  // ---------- nội bộ ----------

  /** Tải cho lớp: người của lớp đó, lớp chưa lưu trữ. Tải cho cả môn: giảng viên của môn. Nhân viên kiểm duyệt tải được cả hai. */
  private async assertCanUpload(userId: string, courseId: string, sectionId: string | null): Promise<void> {
    const role = await this.roleOf(userId);
    if (!role) throw forbidden('Bạn không có quyền tải tài liệu lên.');
    if (!sectionId) {
      await this.classes.getCourse(courseId);
      if (!isStaff(role) && !(await this.classes.isCourseLecturer(userId, courseId))) {
        throw forbidden('Chỉ giảng viên của môn mới tải tài liệu lên cả môn.');
      }
      return;
    }
    if ((await this.classes.courseIdOfSection(sectionId)) !== courseId) throw invalid('Lớp không thuộc môn học này.');
    if (!isStaff(role) && !(await this.belongsToSection(userId, sectionId)))
      throw forbidden('Bạn không thuộc lớp học phần này.');
    if ((await this.classes.getSectionBrief(sectionId)).status === 'ARCHIVED')
      throw conflict('Lớp đã lưu trữ, không thể tải tài liệu lên');
  }

  private async belongsToSection(userId: string, sectionId: string): Promise<boolean> {
    return (
      (await this.classes.isSectionMember(userId, sectionId)) ||
      (await this.classes.isSectionLecturer(userId, sectionId))
    );
  }

  private async requireActive(documentId: string): Promise<Document> {
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, removedAt: null } });
    if (!doc) throw notFound('Không tìm thấy tài liệu này.');
    return doc;
  }

  private async requireReadable(userId: string, documentId: string): Promise<Document> {
    const doc = await this.requireActive(documentId);
    if (!(await this.canReadDocument(userId, documentId))) throw forbidden('Bạn không có quyền xem tài liệu này.');
    return doc;
  }

  private async roleOf(userId: string): Promise<string | null> {
    return (await this.users.findById(userId))?.role ?? null;
  }

  private emit(event: string, documentId: string): void {
    this.events.emit(event, { documentId } satisfies DocumentEvent);
  }
}
