import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { EventsService } from './events.service';
import { PagesService } from './pages.service';

const PAGE = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy trang này.') });
const EVENT = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy sự kiện này.') });

@Controller()
export class PagesController {
  constructor(
    private readonly pages: PagesService,
    private readonly events: EventsService,
  ) {}

  @Post('pages')
  create(@CurrentUser() user: SessionUser, @Body() b: Record<string, unknown> | undefined) {
    return this.pages.createPage(user.id, { name: b?.name, kind: b?.kind });
  }

  @Get('pages')
  list(@CurrentUser() user: SessionUser) {
    return this.pages.listPages(user.id);
  }

  @Get('pages/:id')
  detail(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string) {
    return this.pages.getPage(user.id, id);
  }

  @Post('pages/:id/admins')
  @HttpCode(200)
  async addAdmin(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string, @Body() b: { userId?: unknown } | undefined) {
    if (typeof b?.userId !== 'string' || !b.userId) throw new AppError(422, 'VALIDATION', 'Thiếu mã người dùng cần gán.');
    await this.pages.addPageAdmin(user.id, id, b.userId);
    return { ok: true };
  }

  @Post('pages/:id/posts')
  post(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string, @Body() b: Record<string, unknown> | undefined) {
    return this.pages.createPagePost(user.id, id, { topic: b?.topic, body: b?.body, imageIds: b?.imageIds });
  }

  @Get('pages/:id/posts')
  posts(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.pages.listPagePosts(user.id, id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Post('pages/:id/events')
  createEvent(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string, @Body() b: Record<string, unknown> | undefined) {
    return this.events.createEvent(user.id, id, { title: b?.title, place: b?.place, startsAt: b?.startsAt });
  }

  @Get('pages/:id/events')
  listEvents(@CurrentUser() user: SessionUser, @Param('id', PAGE) id: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.events.listPageEvents(user.id, id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Post('events/:id/attend')
  @HttpCode(200)
  attend(@CurrentUser() user: SessionUser, @Param('id', EVENT) id: string) {
    return this.events.attend(user.id, id, true);
  }

  @Delete('events/:id/attend')
  @HttpCode(200)
  unattend(@CurrentUser() user: SessionUser, @Param('id', EVENT) id: string) {
    return this.events.attend(user.id, id, false);
  }
}
