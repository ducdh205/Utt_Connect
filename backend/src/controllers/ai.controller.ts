import { Body, Controller, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../middlewares/decorators';
import { AiService } from '../services/ai/ai.service';
import { type SessionUser } from '../services/auth/session.service';
import { uuidParam } from '../utils/validation';

const COURSE_ID = uuidParam('Không tìm thấy môn học này.');

@Controller('courses/:id/ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Post('ask')
  ask(
    @CurrentUser() user: SessionUser,
    @Param('id', COURSE_ID) courseId: string,
    @Body() body: { question?: unknown },
  ) {
    return this.ai.ask(user.id, courseId, body?.question);
  }
}
