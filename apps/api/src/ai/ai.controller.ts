import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { AiService } from './ai.service';

const COURSE_UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy môn học này.'),
});

@Controller('courses/:id/ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('ask')
  ask(@CurrentUser() user: SessionUser, @Param('id', COURSE_UUID) courseId: string, @Body() body: { question?: unknown }) {
    return this.ai.ask(user.id, courseId, body?.question);
  }
}
