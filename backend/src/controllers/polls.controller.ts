import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../middlewares/decorators';
import { type CreatePollInput, voteSchema } from '../models/chat.model';
import { type SessionUser } from '../services/auth/session.service';
import { PollsService } from '../services/chat/polls.service';
import { parseInput, uuidParam } from '../utils/validation';

const UUID = uuidParam();

@Controller()
export class PollsController {
  constructor(private readonly polls: PollsService) {}

  @Post('conversations/:id/polls')
  create(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.polls.createPoll(id, user.id, (body ?? {}) as CreatePollInput);
  }

  @Get('polls/:id')
  get(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.polls.getPoll(user.id, id);
  }

  @Post('polls/:id/vote')
  @HttpCode(200)
  vote(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    const { optionIndex } = parseInput(voteSchema, body ?? {});
    return this.polls.vote(user.id, id, optionIndex);
  }
}
