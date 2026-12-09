import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { LearningService } from './learning.service';

const uuid = (what: string) => new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', `Không tìm thấy ${what} này.`) });
const COURSE = uuid('môn học');
const QUESTION = uuid('câu hỏi');
const ANSWER = uuid('câu trả lời');
const MESSAGE = uuid('tin nhắn');
const ATTACHMENT = uuid('tệp');
const REVIEW = uuid('bài kinh nghiệm');
const num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

@Controller()
export class LearningController {
  constructor(private readonly learning: LearningService) {}

  @Get('courses/:id/questions')
  listQuestions(@Param('id', COURSE) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.learning.listQuestions(id, { cursor: cursor || undefined, limit: num(limit) });
  }

  @Post('courses/:id/questions')
  ask(@CurrentUser() user: SessionUser, @Param('id', COURSE) id: string, @Body() b: { title?: unknown; body?: unknown }) {
    return this.learning.askQuestion(user.id, { courseId: id, title: b?.title, body: b?.body });
  }

  @Get('questions/:id')
  question(@CurrentUser() user: SessionUser, @Param('id', QUESTION) id: string) {
    return this.learning.getQuestion(user.id, id);
  }

  /** Tác giả xóa câu hỏi của mình; MODERATOR/ADMIN xóa được mọi câu (ghi nhật ký). */
  @Delete('questions/:id')
  @HttpCode(200)
  async deleteQuestion(@CurrentUser() user: SessionUser, @Param('id', QUESTION) id: string) {
    await this.learning.deleteQuestion(user.id, id);
    return { ok: true };
  }

  @Post('questions/:id/answers')
  answer(@CurrentUser() user: SessionUser, @Param('id', QUESTION) id: string, @Body() b: { body?: unknown }) {
    return this.learning.answer(user.id, id, b?.body);
  }

  @Delete('answers/:id')
  @HttpCode(200)
  async deleteAnswer(@CurrentUser() user: SessionUser, @Param('id', ANSWER) id: string) {
    await this.learning.deleteAnswer(user.id, id);
    return { ok: true };
  }

  @Post('answers/:id/accept')
  async accept(@CurrentUser() user: SessionUser, @Param('id', ANSWER) id: string) {
    await this.learning.acceptAnswer(user.id, id);
    return { ok: true };
  }

  @Post('messages/:id/question')
  fromMessage(@CurrentUser() user: SessionUser, @Param('id', MESSAGE) id: string) {
    return this.learning.createQuestionFromMessage(user.id, id);
  }

  @Post('attachments/:id/document')
  saveAttachment(@CurrentUser() user: SessionUser, @Param('id', ATTACHMENT) id: string) {
    return this.learning.saveAttachmentAsDocument(user.id, id);
  }

  @Get('courses/:id/reviews')
  reviews(@Param('id', COURSE) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.learning.listReviews(id, { cursor: cursor || undefined, limit: num(limit) });
  }

  @Get('courses/:id/reviews/status')
  reviewStatus(@CurrentUser() user: SessionUser, @Param('id', COURSE) id: string) {
    return this.learning.reviewStatus(user.id, id);
  }

  @Post('courses/:id/reviews')
  writeReview(@CurrentUser() user: SessionUser, @Param('id', COURSE) id: string, @Body() b: { body?: unknown; difficulty?: unknown }) {
    return this.learning.writeCourseReview(user.id, { courseId: id, body: b?.body, difficulty: b?.difficulty });
  }

  @Delete('reviews/:id')
  @HttpCode(200)
  async deleteReview(@CurrentUser() user: SessionUser, @Param('id', REVIEW) id: string) {
    await this.learning.deleteReview(user.id, id);
    return { ok: true };
  }
}
