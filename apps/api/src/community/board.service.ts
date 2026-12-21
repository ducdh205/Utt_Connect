import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CLASSIFIED_KINDS,
  CLASSIFIED_TITLE_MAX,
  COMMUNITY_BODY_MAX,
  STUDY_KINDS,
  type ClassifiedDto,
  type ClassifiedKind,
  type ConversationDto,
  type Page,
  type StudyKind,
  type StudyPostDto,
} from '@utt/shared';
import { ChatService } from '../chat/chat.service';
import { ClassesService } from '../classes/classes.service';
import { AUDIT, type AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { assertClean } from '../common/text';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import { decodeCursor, encodeCursor, FEED_DEFAULT_LIMIT, FEED_MAX_LIMIT } from '../feed/feed.service';
import type { Prisma } from '../generated/prisma/client';
import { ModerationService } from '../moderation/moderation.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const bad = (message: string) => new AppError(422, 'VALIDATION', message);
const STUDY_NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài đăng này.');
const CLASSIFIED_NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin rao này.');

interface BoardListInput {
  cursor?: string;
  limit?: number;
  kind?: string;
  courseId?: string;
}

function text(v: unknown, label: string, max: number): string {
  const s = typeof v === 'string' ? v.normalize('NFC').trim() : '';
  if (!s) throw bad(`${label} không được để trống.`);
  if (s.length > max) throw bad(`${label} tối đa ${max} ký tự.`);
  return s;
}

function kindOf<T extends string>(v: unknown, allowed: readonly T[], label: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) throw bad(`${label} không hợp lệ.`);
  return v as T;
}

const studyInclude = { course: { select: { id: true, code: true, name: true } } } satisfies Prisma.StudyPostInclude;
type StudyRow = Prisma.StudyPostGetPayload<{ include: typeof studyInclude }>;
type ClassifiedRow = Prisma.ClassifiedGetPayload<object>;

/** Bảng tin cộng đồng: bài tìm bạn học, gia sư (StudyPost) và rao vặt (Classified). Văn bản thuần, ẩn mềm bằng hiddenAt. */
@Injectable()
export class BoardService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    private readonly moderation: ModerationService,
    @Inject(AUDIT) private readonly audit: AuditPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.moderation.registerTarget('STUDY_POST', {
      canSee: async (userId, id) => {
        const p = await this.prisma.studyPost.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
        return !!p && !(await this.safety.isBlocked(userId, p.authorId));
      },
      preview: async (id) => {
        const p = await this.prisma.studyPost.findUnique({ where: { id }, select: { body: true, hiddenAt: true, authorId: true } });
        if (!p) return null;
        return { summary: p.body.slice(0, 200), hidden: p.hiddenAt !== null, authorId: p.authorId, authorName: (await this.users.findById(p.authorId))?.name ?? null };
      },
      hide: async (_actor, id) => {
        await this.prisma.studyPost.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: 'study_post.hide', targetType: 'StudyPost' };
      },
      unhide: async (_actor, id) => {
        await this.prisma.studyPost.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'study_post.unhide', targetType: 'StudyPost' };
      },
    });
    this.moderation.registerTarget('CLASSIFIED', {
      canSee: async (userId, id) => {
        const p = await this.prisma.classified.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
        return !!p && !(await this.safety.isBlocked(userId, p.authorId));
      },
      preview: async (id) => {
        const p = await this.prisma.classified.findUnique({ where: { id }, select: { title: true, hiddenAt: true, authorId: true } });
        if (!p) return null;
        return { summary: p.title, hidden: p.hiddenAt !== null, authorId: p.authorId, authorName: (await this.users.findById(p.authorId))?.name ?? null };
      },
      hide: async (_actor, id) => {
        await this.prisma.classified.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: 'classified.hide', targetType: 'Classified' };
      },
      unhide: async (_actor, id) => {
        await this.prisma.classified.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'classified.unhide', targetType: 'Classified' };
      },
    });
  }

  // ---------- bạn học, gia sư ----------

  async createStudyPost(userId: string, input: { kind?: unknown; courseId?: unknown; body?: unknown }): Promise<StudyPostDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = kindOf(input.kind, STUDY_KINDS, 'Loại bài đăng');
    const body = text(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(body);
    const courseId = await this.courseIdOf(input.courseId);
    const row = await this.prisma.studyPost.create({ data: { authorId: userId, kind, courseId, body, createdAt: this.clock.now() }, include: studyInclude });
    return (await this.studyDtos(userId, [row]))[0];
  }

  async listStudyPosts(userId: string, q: BoardListInput = {}): Promise<Page<StudyPostDto>> {
    const limit = this.limitOf(q.limit);
    const and: Prisma.StudyPostWhereInput[] = [];
    const where: Prisma.StudyPostWhereInput = { hiddenAt: null, AND: and };
    if (q.kind) where.kind = kindOf(q.kind, STUDY_KINDS, 'Loại bài đăng');
    if (q.courseId) where.courseId = q.courseId;
    const blocked = await this.safety.blockedWith(userId);
    if (blocked.length > 0) where.authorId = { notIn: blocked };
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      and.push({ OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] });
    }
    const rows = await this.prisma.studyPost.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1, include: studyInclude });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.studyDtos(userId, page.items), nextCursor: page.nextCursor };
  }

  async updateStudyPost(userId: string, id: string, input: { body?: unknown; courseId?: unknown }): Promise<StudyPostDto> {
    const p = await this.prisma.studyPost.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw STUDY_NOT_FOUND();
    if (p.authorId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ sửa được bài đăng của mình.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const data: Prisma.StudyPostUncheckedUpdateInput = {};
    if (input.body !== undefined) data.body = text(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(data.body as string | undefined);
    if (input.courseId !== undefined) data.courseId = await this.courseIdOf(input.courseId);
    const row = await this.prisma.studyPost.update({ where: { id }, data, include: studyInclude });
    return (await this.studyDtos(userId, [row]))[0];
  }

  async deleteStudyPost(actorId: string, id: string): Promise<void> {
    const p = await this.prisma.studyPost.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw STUDY_NOT_FOUND();
    const byStaff = await this.assertAuthorOrStaff(actorId, p.authorId, 'Bạn chỉ xóa được bài đăng của mình.');
    await this.prisma.studyPost.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.audit.audit(actorId, 'study_post.hide', 'StudyPost', id, { via: 'delete' });
  }

  async contactStudyPost(userId: string, id: string): Promise<ConversationDto> {
    const p = await this.prisma.studyPost.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw STUDY_NOT_FOUND();
    return this.contact(userId, p.authorId);
  }

  // ---------- rao vặt ----------

  async createClassified(userId: string, input: { kind?: unknown; title?: unknown; body?: unknown }): Promise<ClassifiedDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = kindOf(input.kind, CLASSIFIED_KINDS, 'Loại tin rao');
    const title = text(input.title, 'Tiêu đề', CLASSIFIED_TITLE_MAX);
    const body = text(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(title, body);
    const row = await this.prisma.classified.create({ data: { authorId: userId, kind, title, body, createdAt: this.clock.now() } });
    return (await this.classifiedDtos(userId, [row]))[0];
  }

  async listClassifieds(userId: string, q: BoardListInput = {}): Promise<Page<ClassifiedDto>> {
    const limit = this.limitOf(q.limit);
    const and: Prisma.ClassifiedWhereInput[] = [];
    const where: Prisma.ClassifiedWhereInput = { hiddenAt: null, AND: and };
    if (q.kind) where.kind = kindOf(q.kind, CLASSIFIED_KINDS, 'Loại tin rao');
    const blocked = await this.safety.blockedWith(userId);
    if (blocked.length > 0) where.authorId = { notIn: blocked };
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      and.push({ OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] });
    }
    const rows = await this.prisma.classified.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit + 1 });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.classifiedDtos(userId, page.items), nextCursor: page.nextCursor };
  }

  async updateClassified(userId: string, id: string, input: { title?: unknown; body?: unknown }): Promise<ClassifiedDto> {
    const p = await this.prisma.classified.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw CLASSIFIED_NOT_FOUND();
    if (p.authorId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ sửa được tin rao của mình.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const data: Prisma.ClassifiedUpdateInput = {};
    if (input.title !== undefined) data.title = text(input.title, 'Tiêu đề', CLASSIFIED_TITLE_MAX);
    assertClean(data.title as string | undefined);
    if (input.body !== undefined) data.body = text(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(data.body as string | undefined);
    const row = await this.prisma.classified.update({ where: { id }, data });
    return (await this.classifiedDtos(userId, [row]))[0];
  }

  async deleteClassified(actorId: string, id: string): Promise<void> {
    const p = await this.prisma.classified.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw CLASSIFIED_NOT_FOUND();
    const byStaff = await this.assertAuthorOrStaff(actorId, p.authorId, 'Bạn chỉ xóa được tin rao của mình.');
    await this.prisma.classified.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.audit.audit(actorId, 'classified.hide', 'Classified', id, { via: 'delete' });
  }

  async contactClassified(userId: string, id: string): Promise<ConversationDto> {
    const p = await this.prisma.classified.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!p) throw CLASSIFIED_NOT_FOUND();
    return this.contact(userId, p.authorId);
  }

  // ---------- nội bộ ----------

  /** Mở hội thoại riêng thông thường (tôn trọng chặn và chính sách nhắn tin của người nhận). */
  private async contact(userId: string, authorId: string): Promise<ConversationDto> {
    if (authorId === userId) throw bad('Đây là bài của bạn, không thể tự nhắn tin cho mình.');
    return this.chat.openDirect(userId, authorId);
  }

  /** Trả true nếu người thao tác là nhân sự kiểm duyệt (không phải tác giả); ném 403 nếu không đủ quyền. */
  private async assertAuthorOrStaff(actorId: string, authorId: string, message: string): Promise<boolean> {
    if (actorId === authorId) return false;
    await this.users.assertStaff(actorId, message);
    return true;
  }

  private limitOf(limit: number | undefined): number {
    return limit === undefined || !Number.isFinite(limit) ? FEED_DEFAULT_LIMIT : Math.min(FEED_MAX_LIMIT, Math.max(1, Math.floor(limit)));
  }

  private async courseIdOf(v: unknown): Promise<string | null> {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string') throw bad('Môn học không hợp lệ.');
    try {
      return (await this.classes.getCourse(v)).id;
    } catch {
      throw bad('Môn học không tồn tại.');
    }
  }

  private async authorNames(rows: { authorId: string }[]): Promise<Map<string, string>> {
    const users = await this.users.findByIds([...new Set(rows.map((r) => r.authorId))]);
    return new Map(users.map((u) => [u.id, u.name]));
  }

  private async studyDtos(viewerId: string, rows: StudyRow[]): Promise<StudyPostDto[]> {
    const names = await this.authorNames(rows);
    return rows.map((r) => ({
      id: r.id,
      author: { id: r.authorId, name: names.get(r.authorId) ?? 'Người dùng đã xóa' },
      kind: r.kind as StudyKind,
      courseId: r.courseId,
      course: r.course,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
      mine: r.authorId === viewerId,
    }));
  }

  private async classifiedDtos(viewerId: string, rows: ClassifiedRow[]): Promise<ClassifiedDto[]> {
    const names = await this.authorNames(rows);
    return rows.map((r) => ({
      id: r.id,
      author: { id: r.authorId, name: names.get(r.authorId) ?? 'Người dùng đã xóa' },
      kind: r.kind as ClassifiedKind,
      title: r.title,
      body: r.body,
      createdAt: r.createdAt.toISOString(),
      mine: r.authorId === viewerId,
    }));
  }
}
