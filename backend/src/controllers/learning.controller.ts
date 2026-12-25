import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { ChatExportService } from '../services/learning/chat-export.service';
import { CourseReviewsService } from '../services/learning/course-reviews.service';
import { QuestionsService } from '../services/learning/questions.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const COURSE_ID = uuidParam('Không tìm thấy môn học này.');
const QUESTION_ID = uuidParam('Không tìm thấy câu hỏi này.');
const ANSWER_ID = uuidParam('Không tìm thấy câu trả lời này.');
const MESSAGE_ID = uuidParam('Không tìm thấy tin nhắn này.');
const ATTACHMENT_ID = uuidParam('Không tìm thấy tệp này.');
const REVIEW_ID = uuidParam('Không tìm thấy bài kinh nghiệm này.');

@Controller()
export class LearningController {
  constructor(
    private readonly questions: QuestionsService,
    private readonly reviews: CourseReviewsService,
    private readonly chatExport: ChatExportService,
  ) {}

  @Get('courses/:id/questions')
  listQuestions(@CurrentUser() user: SessionUser, @Param('id', COURSE_ID) id: string, @PageQuery() page: PageOptions) {
    return this.questions.listQuestions(user.id, id, page);
  }

  @Post('courses/:id/questions')
  ask(
    @CurrentUser() user: SessionUser,
    @Param('id', COURSE_ID) id: string,
    @Body() body: { title?: unknown; body?: unknown } | undefined,
  ) {
    return this.questions.askQuestion(user.id, { courseId: id, title: body?.title, body: body?.body });
  }

  @Get('questions/:id')
  question(@CurrentUser() user: SessionUser, @Param('id', QUESTION_ID) id: string) {
    return this.questions.getQuestion(user.id, id);
  }

  /** Tác giả xóa câu hỏi của mình; MODERATOR/ADMIN xóa được mọi câu (ghi nhật ký). */
  @Delete('questions/:id')
  @HttpCode(200)
  async deleteQuestion(@CurrentUser() user: SessionUser, @Param('id', QUESTION_ID) id: string) {
    await this.questions.deleteQuestion(user.id, id);
    return { ok: true };
  }

  @Post('questions/:id/answers')
  answer(
    @CurrentUser() user: SessionUser,
    @Param('id', QUESTION_ID) id: string,
    @Body() body: { body?: unknown } | undefined,
  ) {
    return this.questions.answer(user.id, id, body?.body);
  }

  @Delete('answers/:id')
  @HttpCode(200)
  async deleteAnswer(@CurrentUser() user: SessionUser, @Param('id', ANSWER_ID) id: string) {
    await this.questions.deleteAnswer(user.id, id);
    return { ok: true };
  }

  @Post('answers/:id/accept')
  async accept(@CurrentUser() user: SessionUser, @Param('id', ANSWER_ID) id: string) {
    await this.questions.acceptAnswer(user.id, id);
    return { ok: true };
  }

  @Post('messages/:id/question')
  fromMessage(@CurrentUser() user: SessionUser, @Param('id', MESSAGE_ID) id: string) {
    return this.chatExport.createQuestionFromMessage(user.id, id);
  }

  @Post('attachments/:id/document')
  saveAttachment(@CurrentUser() user: SessionUser, @Param('id', ATTACHMENT_ID) id: string) {
    return this.chatExport.saveAttachmentAsDocument(user.id, id);
  }

  @Get('courses/:id/reviews')
  listReviews(@CurrentUser() user: SessionUser, @Param('id', COURSE_ID) id: string, @PageQuery() page: PageOptions) {
    return this.reviews.listReviews(user.id, id, page);
  }

  @Get('courses/:id/reviews/status')
  reviewStatus(@CurrentUser() user: SessionUser, @Param('id', COURSE_ID) id: string) {
    return this.reviews.reviewStatus(user.id, id);
  }

  @Post('courses/:id/reviews')
  writeReview(
    @CurrentUser() user: SessionUser,
    @Param('id', COURSE_ID) id: string,
    @Body() body: { body?: unknown; difficulty?: unknown } | undefined,
  ) {
    return this.reviews.writeCourseReview(user.id, { courseId: id, body: body?.body, difficulty: body?.difficulty });
  }

  @Delete('reviews/:id')
  @HttpCode(200)
  async deleteReview(@CurrentUser() user: SessionUser, @Param('id', REVIEW_ID) id: string) {
    await this.reviews.deleteReview(user.id, id);
    return { ok: true };
  }
}
