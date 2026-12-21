import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import {
  ANSWER_BODY_MAX,
  LEARNING_EVENTS,
  LIFECYCLE_EVENTS,
  QUESTION_BODY_MAX,
  QUESTION_TITLE_MAX,
  REVIEW_BODY_MAX,
  isStaff,
  type AnswerAcceptedEvent,
  type AnswerDto,
  type CourseReviewDto,
  type Page,
  type QuestionDetailDto,
  type QuestionDto,
  type ReviewStatusDto,
  type SectionArchivedEvent,
} from '@utt/shared';
import { AttachmentsService } from '../chat/attachments.service';
import { ChatService } from '../chat/chat.service';
import { ClassesService } from '../classes/classes.service';
import { AUDIT, type AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { assertClean, excerpt } from '../common/text';
import { StorageService } from '../common/storage.service';
import { paginate } from '../common/pagination';
import { DocumentsService } from '../documents/documents.service';
import { decodeCursor, encodeCursor } from '../feed/feed.service';
import { ModerationService } from '../moderation/moderation.service';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const AUTHOR = { select: { id: true, name: true } } as const;
const QUESTION_NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi này.');
const ANSWER_NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu trả lời này.');
const REVIEW_NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài kinh nghiệm này.');
/** Đếm câu trả lời còn hiển thị. */
const ANSWER_COUNT = { _count: { select: { answers: { where: { hiddenAt: null } } } } } as const;

const clamp = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? DEFAULT_LIMIT : Math.min(MAX_LIMIT, Math.max(1, Math.floor(n))));

function text(v: unknown, field: string, max: number): string {
  const s = typeof v === 'string' ? v.normalize('NFC').trim() : '';
  if (!s) throw new AppError(422, 'VALIDATION', `Hãy nhập ${field}.`);
  if (s.length > max) throw new AppError(422, 'VALIDATION', `${field[0].toUpperCase()}${field.slice(1)} tối đa ${max} ký tự.`);
  return s;
}

/** Tiêu đề từ nội dung tin: dòng đầu có chữ, cắt tối đa ~120 ký tự. */
function titleOf(body: string): string {
  const first = body.split('\n').find((l) => l.trim()) ?? body;
  const t = first.trim();
  return t.length <= 120 ? t : `${t.slice(0, 119).trimEnd()}…`;
}

async function readAll(stream: AsyncIterable<Buffer | string>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

@Injectable()
export class LearningService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly chat: ChatService,
    private readonly attachments: AttachmentsService,
    private readonly documents: DocumentsService,
    private readonly storage: StorageService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    private readonly moderation: ModerationService,
    @Inject(AUDIT) private readonly audit: AuditPort,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Hỏi đáp và kinh nghiệm môn là nội dung người dùng viết, ai đã duyệt cũng đọc được: báo cáo và ẩn được như bài đăng. */
  onModuleInit(): void {
    const authorName = async (id: string) => (await this.users.findById(id))?.name ?? null;
    this.moderation.registerTarget('QUESTION', {
      canSee: async (_u, id) => !!(await this.prisma.question.findFirst({ where: { id, hiddenAt: null }, select: { id: true } })),
      preview: async (id) => {
        const q = await this.prisma.question.findUnique({ where: { id }, select: { title: true, body: true, hiddenAt: true, authorId: true } });
        return q && { summary: excerpt(`${q.title}: ${q.body}`), hidden: q.hiddenAt !== null, authorId: q.authorId, authorName: await authorName(q.authorId) };
      },
      hide: async (_actor, id) => {
        await this.prisma.question.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: 'question.hide', targetType: 'Question' };
      },
      unhide: async (_actor, id) => {
        await this.prisma.question.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'question.unhide', targetType: 'Question' };
      },
    });
    this.moderation.registerTarget('ANSWER', {
      canSee: async (_u, id) =>
        !!(await this.prisma.answer.findFirst({ where: { id, hiddenAt: null, question: { hiddenAt: null } }, select: { id: true } })),
      preview: async (id) => {
        const a = await this.prisma.answer.findUnique({ where: { id }, select: { body: true, hiddenAt: true, authorId: true } });
        return a && { summary: excerpt(a.body), hidden: a.hiddenAt !== null, authorId: a.authorId, authorName: await authorName(a.authorId) };
      },
      hide: async (_actor, id) => {
        await this.prisma.answer.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: 'answer.hide', targetType: 'Answer' };
      },
      unhide: async (_actor, id) => {
        await this.prisma.answer.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'answer.unhide', targetType: 'Answer' };
      },
    });
    this.moderation.registerTarget('COURSE_REVIEW', {
      canSee: async (_u, id) => !!(await this.prisma.courseReview.findFirst({ where: { id, hiddenAt: null }, select: { id: true } })),
      preview: async (id) => {
        const r = await this.prisma.courseReview.findUnique({ where: { id }, select: { body: true, hiddenAt: true, userId: true } });
        return r && { summary: excerpt(r.body), hidden: r.hiddenAt !== null, authorId: r.userId, authorName: await authorName(r.userId) };
      },
      hide: async (_actor, id) => {
        await this.prisma.courseReview.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
        return { action: 'course_review.hide', targetType: 'CourseReview' };
      },
      unhide: async (_actor, id) => {
        await this.prisma.courseReview.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'course_review.unhide', targetType: 'CourseReview' };
      },
    });
  }

  /** Tác giả xóa của mình (false); MODERATOR/ADMIN xóa của người khác (true, ghi nhật ký); còn lại 403. */
  private async authorOrStaff(actorId: string, authorId: string, message: string): Promise<boolean> {
    if (actorId === authorId) return false;
    await this.users.assertStaff(actorId, message);
    return true;
  }

  /** Xóa câu hỏi: ẩn mềm (câu trả lời đi theo). */
  async deleteQuestion(actorId: string, id: string): Promise<void> {
    const q = await this.prisma.question.findFirst({ where: { id, hiddenAt: null }, select: { authorId: true } });
    if (!q) throw QUESTION_NOT_FOUND();
    const byStaff = await this.authorOrStaff(actorId, q.authorId, 'Bạn chỉ xóa được câu hỏi của mình.');
    await this.prisma.question.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.audit.audit(actorId, 'question.hide', 'Question', id, { via: 'delete' });
  }

  async deleteAnswer(actorId: string, id: string): Promise<void> {
    const a = await this.prisma.answer.findFirst({ where: { id, hiddenAt: null, question: { hiddenAt: null } }, select: { authorId: true } });
    if (!a) throw ANSWER_NOT_FOUND();
    const byStaff = await this.authorOrStaff(actorId, a.authorId, 'Bạn chỉ xóa được câu trả lời của mình.');
    await this.prisma.answer.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.audit.audit(actorId, 'answer.hide', 'Answer', id, { via: 'delete' });
  }

  /** Tác giả xóa hẳn bài của mình (để viết lại được); người kiểm duyệt thì ẩn mềm và ghi nhật ký. */
  async deleteReview(actorId: string, id: string): Promise<void> {
    const r = await this.prisma.courseReview.findFirst({ where: { id, hiddenAt: null }, select: { userId: true } });
    if (!r) throw REVIEW_NOT_FOUND();
    const byStaff = await this.authorOrStaff(actorId, r.userId, 'Bạn chỉ xóa được bài kinh nghiệm của mình.');
    if (!byStaff) {
      await this.prisma.courseReview.deleteMany({ where: { id, hiddenAt: null } });
      return;
    }
    await this.prisma.courseReview.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    await this.audit.audit(actorId, 'course_review.hide', 'CourseReview', id, { via: 'delete' });
  }

  // ---------- hỏi đáp ----------

  async askQuestion(userId: string, input: { courseId: string; title: unknown; body: unknown }, sourceMessageId?: string): Promise<QuestionDto> {
    const title = text(input.title, 'tiêu đề câu hỏi', QUESTION_TITLE_MAX);
    const body = text(input.body, 'nội dung câu hỏi', QUESTION_BODY_MAX);
    assertClean(title, body);
    await this.classes.getCourse(input.courseId);
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.question.create({
      data: { courseId: input.courseId, authorId: userId, title, body, sourceMessageId: sourceMessageId ?? null },
      include: { author: AUTHOR, ...ANSWER_COUNT },
    });
    return this.toQuestionDto(row);
  }

  private toQuestionDto(r: {
    id: string;
    courseId: string;
    title: string;
    body: string;
    createdAt: Date;
    acceptedAnswerId: string | null;
    sourceMessageId: string | null;
    author: { id: string; name: string };
    _count: { answers: number };
  }): QuestionDto {
    return {
      id: r.id,
      courseId: r.courseId,
      title: r.title,
      body: r.body,
      author: r.author,
      createdAt: r.createdAt.toISOString(),
      answerCount: r._count.answers,
      acceptedAnswerId: r.acceptedAnswerId,
      sourceMessageId: r.sourceMessageId,
    };
  }

  async listQuestions(courseId: string, q: { cursor?: string; limit?: number } = {}): Promise<Page<QuestionDto>> {
    await this.classes.getCourse(courseId);
    const limit = clamp(q.limit);
    const c = q.cursor ? decodeCursor(q.cursor) : null;
    const rows = await this.prisma.question.findMany({
      where: {
        courseId,
        hiddenAt: null,
        ...(c ? { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { author: AUTHOR, ...ANSWER_COUNT },
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: page.items.map((r) => this.toQuestionDto(r)), nextCursor: page.nextCursor };
  }

  private async canAccept(userId: string, question: { authorId: string; courseId: string }): Promise<boolean> {
    if (question.authorId === userId) return true;
    if (await this.classes.isCourseLecturer(userId, question.courseId)) return true;
    return isStaff((await this.users.findById(userId))?.role);
  }

  async getQuestion(userId: string, questionId: string): Promise<QuestionDetailDto> {
    const r = await this.prisma.question.findFirst({
      where: { id: questionId, hiddenAt: null },
      include: { author: AUTHOR, ...ANSWER_COUNT, answers: { where: { hiddenAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { author: AUTHOR } } },
    });
    if (!r) throw QUESTION_NOT_FOUND();
    return {
      ...this.toQuestionDto(r),
      answers: r.answers.map((a) => this.toAnswerDto(a, r.acceptedAnswerId)),
      canAccept: await this.canAccept(userId, r),
    };
  }

  private toAnswerDto(a: { id: string; questionId: string; body: string; createdAt: Date; author: { id: string; name: string } }, acceptedId: string | null): AnswerDto {
    return { id: a.id, questionId: a.questionId, body: a.body, author: a.author, createdAt: a.createdAt.toISOString(), accepted: a.id === acceptedId };
  }

  async answer(userId: string, questionId: string, body: unknown): Promise<AnswerDto> {
    const clean = text(body, 'nội dung câu trả lời', ANSWER_BODY_MAX);
    assertClean(clean);
    const q = await this.prisma.question.findFirst({ where: { id: questionId, hiddenAt: null }, select: { id: true, authorId: true, title: true, courseId: true } });
    if (!q) throw QUESTION_NOT_FOUND();
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.answer.create({ data: { questionId, authorId: userId, body: clean }, include: { author: AUTHOR } });
    if (q.authorId && q.authorId !== userId) {
      await this.notifications
        .notify([q.authorId], 'question.answered', {
          title: `${row.author.name} đã trả lời câu hỏi của bạn`,
          body: `${q.title}: ${excerpt(clean)}`,
          url: `/courses/${q.courseId}?tab=qa&q=${q.id}`,
          questionId: q.id,
        })
        .catch(() => undefined);
    }
    return this.toAnswerDto(row, null);
  }

  /** Người hỏi, giảng viên của môn hoặc quản trị chọn câu trả lời; chọn lại thì đổi sang câu mới. */
  async acceptAnswer(actorId: string, answerId: string): Promise<void> {
    const a = await this.prisma.answer.findFirst({ where: { id: answerId, hiddenAt: null, question: { hiddenAt: null } }, include: { question: true } });
    if (!a) throw ANSWER_NOT_FOUND();
    if (!(await this.canAccept(actorId, a.question))) {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ người hỏi hoặc giảng viên của môn mới chọn được câu trả lời.');
    }
    if (a.question.acceptedAnswerId === a.id) return;
    await this.prisma.question.update({ where: { id: a.questionId }, data: { acceptedAnswerId: a.id } });
    // Tự chọn câu trả lời của chính mình: không phát sự kiện (điểm uy tín) và không thông báo.
    if (a.authorId === a.question.authorId) return;
    this.events.emit(LEARNING_EVENTS.answerAccepted, { answerId: a.id, authorId: a.authorId } satisfies AnswerAcceptedEvent);
    if (a.authorId !== actorId) {
      await this.notifications.notify([a.authorId], 'answer.accepted', {
        title: 'Câu trả lời của bạn được chọn',
        body: a.question.title,
        url: `/courses/${a.question.courseId}?tab=qa&q=${a.questionId}`,
        questionId: a.questionId,
      });
    }
  }

  // ---------- từ chat ----------

  /** Tin của chính mình trong hội thoại của một lớp → câu hỏi của môn đó. */
  async createQuestionFromMessage(userId: string, messageId: string): Promise<QuestionDto> {
    const m = await this.chat.getMessage(messageId);
    if (!m || m.hidden) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn này.');
    if (m.senderId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ đưa được tin nhắn của chính mình thành câu hỏi.');
    if (!m.sectionId) throw new AppError(422, 'VALIDATION', 'Tin nhắn này không thuộc lớp học phần nào nên không thể lưu thành câu hỏi của môn.');
    const courseId = await this.classes.courseIdOfSection(m.sectionId);
    if (!courseId) throw new AppError(422, 'VALIDATION', 'Tin nhắn này không thuộc môn học nào.');
    const existing = await this.prisma.question.findFirst({
      where: { sourceMessageId: m.id, authorId: userId, hiddenAt: null },
      include: { author: AUTHOR, ...ANSWER_COUNT },
    });
    if (existing) return this.toQuestionDto(existing);
    const body = m.body.trim();
    if (!body) throw new AppError(422, 'VALIDATION', 'Tin nhắn không có nội dung chữ để lưu thành câu hỏi.');
    return this.askQuestion(userId, { courseId, title: titleOf(body), body: body.slice(0, QUESTION_BODY_MAX) }, m.id);
  }

  /** Tệp trong tin của chính mình ở hội thoại lớp → Document của lớp (phạm vi mặc định, theo đúng luật tải lên). */
  async saveAttachmentAsDocument(userId: string, attachmentId: string): Promise<{ id: string; title: string; courseId: string; sectionId: string | null }> {
    const att = await this.attachments.getForCopy(attachmentId);
    if (!att || !att.messageId) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
    const m = await this.chat.getMessage(att.messageId);
    if (!m || m.hidden) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp này.');
    if (m.senderId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ lưu được tệp do chính mình gửi.');
    if (!m.sectionId) throw new AppError(422, 'VALIDATION', 'Tệp này không thuộc lớp học phần nào nên không thể lưu vào tài liệu môn.');
    const courseId = await this.classes.courseIdOfSection(m.sectionId);
    if (!courseId) throw new AppError(422, 'VALIDATION', 'Tệp này không thuộc môn học nào.');
    const buffer = await readAll(await this.storage.getStream(att.storageKey));
    const doc = await this.documents.uploadDocument(userId, { courseId, sectionId: m.sectionId, title: att.name, visibility: 'SECTION' }, { buffer, originalname: att.name });
    return { id: doc.id, title: doc.title, courseId: doc.courseId, sectionId: doc.sectionId };
  }

  // ---------- kinh nghiệm ----------

  hasCompletedCourse(userId: string, courseId: string): Promise<boolean> {
    return this.classes.hasCompletedCourse(userId, courseId);
  }

  private toReviewDto(r: { id: string; courseId: string; body: string; difficulty: number; createdAt: Date; user: { id: string; name: string } }): CourseReviewDto {
    return { id: r.id, courseId: r.courseId, body: r.body, difficulty: r.difficulty, author: r.user, createdAt: r.createdAt.toISOString() };
  }

  /** Mỗi người một bài cho mỗi môn; viết lại thì ghi đè. */
  async writeCourseReview(userId: string, input: { courseId: string; body: unknown; difficulty: unknown }): Promise<CourseReviewDto> {
    await this.classes.getCourse(input.courseId);
    await this.safety.assertNotRestricted(userId, 'POST');
    if (!(await this.hasCompletedCourse(userId, input.courseId))) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn cần học xong môn này (lớp đã lưu trữ) mới viết được kinh nghiệm.');
    }
    const body = text(input.body, 'nội dung kinh nghiệm', REVIEW_BODY_MAX);
    const d = input.difficulty;
    if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > 5) throw new AppError(422, 'VALIDATION', 'Độ khó phải là số nguyên từ 1 đến 5.');
    const existing = await this.prisma.courseReview.findUnique({ where: { courseId_userId: { courseId: input.courseId, userId } }, select: { hiddenAt: true } });
    if (existing?.hiddenAt) throw new AppError(409, 'CONFLICT', 'Bài kinh nghiệm của bạn về môn này đã bị ẩn sau khi kiểm duyệt nên không sửa được.');
    const row = await this.prisma.courseReview.upsert({
      where: { courseId_userId: { courseId: input.courseId, userId } },
      create: { courseId: input.courseId, userId, body, difficulty: d },
      update: { body, difficulty: d },
      include: { user: AUTHOR },
    });
    return this.toReviewDto(row);
  }

  async listReviews(courseId: string, q: { cursor?: string; limit?: number } = {}): Promise<Page<CourseReviewDto>> {
    await this.classes.getCourse(courseId);
    const limit = clamp(q.limit);
    const c = q.cursor ? decodeCursor(q.cursor) : null;
    const rows = await this.prisma.courseReview.findMany({
      where: { courseId, hiddenAt: null, ...(c ? { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { user: AUTHOR },
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: page.items.map((r) => this.toReviewDto(r)), nextCursor: page.nextCursor };
  }

  async reviewStatus(userId: string, courseId: string): Promise<ReviewStatusDto> {
    await this.classes.getCourse(courseId);
    const mine = await this.prisma.courseReview.findUnique({ where: { courseId_userId: { courseId, userId } }, include: { user: AUTHOR } });
    return { completed: await this.hasCompletedCourse(userId, courseId), mine: mine && !mine.hiddenAt ? this.toReviewDto(mine) : null };
  }

  /** Lớp lưu trữ → mời sinh viên ACTIVE viết kinh nghiệm. */
  @OnEvent(LIFECYCLE_EVENTS.sectionArchived)
  async onSectionArchived(e: SectionArchivedEvent): Promise<void> {
    const brief = await this.classes.getSectionBrief(e.sectionId);
    const courseId = await this.classes.courseIdOfSection(e.sectionId);
    if (!courseId) return;
    await this.notifications.notify(await this.classes.listActiveStudentIds(e.sectionId), 'course.review_invite', {
      title: `${brief.courseName} (${brief.code})`,
      body: 'Bạn đã học xong môn này. Hãy chia sẻ kinh nghiệm cho các bạn khóa sau.',
      url: `/courses/${courseId}?tab=experience`,
      sectionId: e.sectionId,
      courseId,
    });
  }
}
