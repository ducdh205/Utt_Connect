import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ANSWER_BODY_MAX,
  isStaff,
  LEARNING_EVENTS,
  QUESTION_BODY_MAX,
  QUESTION_TITLE_MAX,
  type AnswerAcceptedEvent,
  type AnswerDto,
  type Page,
  type QuestionDetailDto,
  type QuestionDto,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { answerInclude, learningText, questionInclude, toAnswerDto, toQuestionDto } from '../../models/learning.model';
import { forbidden, notFound } from '../../utils/errors';
import {
  clampLimit,
  cursorPage,
  NEWEST_FIRST,
  olderThanCursor,
  OLDEST_FIRST,
  type PageOptions,
} from '../../utils/pagination';
import { assertClean, excerpt } from '../../utils/text';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CourseAccessService } from './course-access.service';

const QUESTION_MISSING = 'Không tìm thấy câu hỏi này.';

/** Hỏi đáp của môn học. "Xóa" là ẩn mềm: ghi hiddenAt. */
@Injectable()
export class QuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly access: CourseAccessService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async askQuestion(
    userId: string,
    input: { courseId: string; title: unknown; body: unknown },
    sourceMessageId?: string,
  ): Promise<QuestionDto> {
    const { courseId } = input;
    const title = learningText(input.title, 'tiêu đề câu hỏi', QUESTION_TITLE_MAX);
    const body = learningText(input.body, 'nội dung câu hỏi', QUESTION_BODY_MAX);
    assertClean(title, body);
    await this.classes.getCourse(courseId);
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.question.create({
      data: { courseId, authorId: userId, title, body, sourceMessageId },
      include: questionInclude(await this.access.readableAuthors(userId, courseId)),
    });
    return toQuestionDto(row);
  }

  async listQuestions(viewerId: string, courseId: string, page: PageOptions = {}): Promise<Page<QuestionDto>> {
    await this.classes.getCourse(courseId);
    const authors = await this.access.readableAuthors(viewerId, courseId);
    const limit = clampLimit(page.limit);
    const rows = await this.prisma.question.findMany({
      where: { courseId, hiddenAt: null, author: authors, ...olderThanCursor(page.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: questionInclude(authors),
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: items.map(toQuestionDto), nextCursor };
  }

  /** Câu hỏi kèm các câu trả lời, cũ nhất trước. */
  async getQuestion(userId: string, questionId: string): Promise<QuestionDetailDto> {
    const { courseId } = await this.requireQuestion(userId, questionId);
    const authors = await this.access.readableAuthors(userId, courseId);
    const [question, answers] = await Promise.all([
      this.prisma.question.findUniqueOrThrow({ where: { id: questionId }, include: questionInclude(authors) }),
      this.prisma.answer.findMany({
        where: { questionId, hiddenAt: null, author: authors },
        orderBy: OLDEST_FIRST,
        include: answerInclude,
      }),
    ]);
    return {
      ...toQuestionDto(question),
      answers: answers.map((a) => toAnswerDto(a, question.acceptedAnswerId)),
      canAccept: await this.canAccept(userId, question),
    };
  }

  async deleteQuestion(actorId: string, id: string): Promise<void> {
    const question = await this.requireQuestion(actorId, id);
    const byStaff = await this.users.actsAsStaff(actorId, question.authorId, 'Bạn chỉ xóa được câu hỏi của mình.');
    await this.prisma.question.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'question.hide', 'Question', id, { via: 'delete' });
  }

  async answer(userId: string, questionId: string, input: unknown): Promise<AnswerDto> {
    const body = learningText(input, 'nội dung câu trả lời', ANSWER_BODY_MAX);
    assertClean(body);
    const question = await this.requireQuestion(userId, questionId);
    await this.safety.assertNotRestricted(userId, 'POST');
    const row = await this.prisma.answer.create({
      data: { questionId, authorId: userId, body },
      include: answerInclude,
    });
    if (question.authorId !== userId) {
      const byLecturer = await this.classes.isCourseLecturer(userId, question.courseId);
      await this.notifications
        .notify(
          [question.authorId],
          'question.answered',
          {
            title: `${row.author.name} đã trả lời câu hỏi của bạn`,
            body: `${question.title}: ${excerpt(body)}`,
            url: questionUrl(question),
            questionId,
          },
          // Thầy cô của môn trả lời là việc học: chặn nhau vẫn báo.
          { actorId: byLecturer ? undefined : userId },
        )
        .catch(() => undefined);
    }
    return toAnswerDto(row, null);
  }

  /** Người hỏi, giảng viên của môn hoặc quản trị chọn câu trả lời; chọn lại thì đổi sang câu mới. */
  async acceptAnswer(actorId: string, answerId: string): Promise<void> {
    const answer = await this.requireAnswer(actorId, answerId);
    const { question } = answer;
    if (!(await this.canAccept(actorId, question)))
      throw forbidden('Chỉ người hỏi hoặc giảng viên của môn mới chọn được câu trả lời.');
    if (question.acceptedAnswerId === answerId) return;
    await this.prisma.question.update({ where: { id: question.id }, data: { acceptedAnswerId: answerId } });
    // Tự chọn câu trả lời của chính mình: không phát sự kiện (điểm uy tín) và không thông báo.
    if (answer.authorId === question.authorId) return;
    this.events.emit(LEARNING_EVENTS.answerAccepted, {
      answerId,
      authorId: answer.authorId,
    } satisfies AnswerAcceptedEvent);
    if (answer.authorId !== actorId) {
      await this.notifications.notify([answer.authorId], 'answer.accepted', {
        title: 'Câu trả lời của bạn được chọn',
        body: question.title,
        url: questionUrl(question),
        questionId: question.id,
      });
    }
  }

  async deleteAnswer(actorId: string, id: string): Promise<void> {
    const answer = await this.requireAnswer(actorId, id);
    const byStaff = await this.users.actsAsStaff(actorId, answer.authorId, 'Bạn chỉ xóa được câu trả lời của mình.');
    await this.prisma.answer.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'answer.hide', 'Answer', id, { via: 'delete' });
  }

  private async requireQuestion(viewerId: string, id: string) {
    const question = await this.prisma.question.findFirst({ where: { id, hiddenAt: null } });
    if (!question || !(await this.access.canRead(viewerId, question.courseId, [question.authorId])))
      throw notFound(QUESTION_MISSING);
    return question;
  }

  /** Phải đọc được cả câu hỏi chứa nó. */
  private async requireAnswer(viewerId: string, id: string) {
    const answer = await this.prisma.answer.findFirst({
      where: { id, hiddenAt: null, question: { hiddenAt: null } },
      include: { question: true },
    });
    const authors = answer ? [answer.authorId, answer.question.authorId] : [];
    if (!answer || !(await this.access.canRead(viewerId, answer.question.courseId, authors)))
      throw notFound('Không tìm thấy câu trả lời này.');
    return answer;
  }

  private async canAccept(userId: string, question: { authorId: string; courseId: string }): Promise<boolean> {
    if (question.authorId === userId) return true;
    if (await this.classes.isCourseLecturer(userId, question.courseId)) return true;
    return isStaff((await this.users.findById(userId))?.role);
  }
}

const questionUrl = (q: { id: string; courseId: string }) => `/courses/${q.courseId}?tab=qa&q=${q.id}`;
