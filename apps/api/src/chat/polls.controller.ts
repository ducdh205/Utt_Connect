import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { z } from 'zod';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { PollsService } from './polls.service';

const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.'),
});
const voteSchema = z.object({ optionIndex: z.number({ error: 'Cần có optionIndex là số nguyên.' }).int('Cần có optionIndex là số nguyên.') });

@Controller()
export class PollsController {
  constructor(private readonly polls: PollsService) {}

  @Post('conversations/:id/polls')
  create(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.polls.createPoll(id, user.id, (body ?? {}) as { question: string; options: string[] });
  }

  @Get('polls/:id')
  get(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.polls.getPoll(user.id, id);
  }

  @Post('polls/:id/vote')
  @HttpCode(200)
  vote(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    const parsed = voteSchema.safeParse(body ?? {});
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    return this.polls.vote(user.id, id, parsed.data.optionIndex);
  }
}
