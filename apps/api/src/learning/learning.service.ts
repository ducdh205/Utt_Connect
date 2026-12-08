import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import {
  ANSWER_BODY_MAX,
  LEARNING_EVENTS,
  LIFECYCLE_EVENTS,
  QUESTION_BODY_MAX,
  QUESTION_TITLE_MAX,
  REVIEW_BODY_MAX,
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
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { StorageService } from '../common/storage.service';
import { paginate } from '../common/pagination';
import { DocumentsService } from '../documents/documents.service';
import { decodeCursor, encodeCursor } from '../feed/feed.service';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const AUTHOR = { select: { id: true, name: true } } as const;
const isStaff = (role: string | undefined) => role === 'ADMIN' || role === 'MODERATOR';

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
export class LearningService {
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
  ) {}

  // ---------- hỏi đáp ----------

  async askQuestion(userId: string, input: { courseId: string; title: unknown; body: unknown }, sourceMessageId?: string): Promise<QuestionDto> {
    const title = text(input.title, 'tiêu đề câu hỏi', QUESTION_TITLE_MAX);
    const body = text(input.body, 'nội dung câu hỏi', QUESTION_BODY_MAX);
    await this.classes.getCourse(input.courseId);
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.question.create({
      data: { courseId: input.courseId, authorId: userId, title, body, sourceMessageId: sourceMessageId ?? null },
      include: { author: AUTHOR, _count: { select: { answers: true } } },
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
        ...(c ? { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { author: AUTHOR, _count: { select: { answers: true } } },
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
    const r = await this.prisma.question.findUnique({
      where: { id: questionId },
      include: { author: AUTHOR, _count: { select: { answers: true } }, answers: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { author: AUTHOR } } },
    });
    if (!r) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi này.');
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
    const q = await this.prisma.question.findUnique({ where: { id: questionId }, select: { id: true } });
    if (!q) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi này.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.answer.create({ data: { questionId, authorId: userId, body: clean }, include: { author: AUTHOR } });
    return this.toAnswerDto(row, null);
  }

  /** Người hỏi, giảng viên của môn hoặc quản trị chọn câu trả lời; chọn lại thì đổi sang câu mới. */
  async acceptAnswer(actorId: string, answerId: string): Promise<void> {
    const a = await this.prisma.answer.findUnique({ where: { id: answerId }, include: { question: true } });
    if (!a) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy câu trả lời này.');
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
      where: { sourceMessageId: m.id, authorId: userId },
      include: { author: AUTHOR, _count: { select: { answers: true } } },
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
      where: { courseId, ...(c ? { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] } : {}) },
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
    return { completed: await this.hasCompletedCourse(userId, courseId), mine: mine ? this.toReviewDto(mine) : null };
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
