import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { EventsService } from '../services/feed/events.service';
import { PagesService } from '../services/feed/pages.service';
import { invalid } from '../utils/errors';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const PAGE_ID = uuidParam('Không tìm thấy trang này.');
const EVENT_ID = uuidParam('Không tìm thấy sự kiện này.');

@Controller()
export class PagesController {
  constructor(
    private readonly pages: PagesService,
    private readonly events: EventsService,
  ) {}

  @Post('pages')
  create(@CurrentUser() user: SessionUser, @Body() body: Record<string, unknown> | undefined) {
    return this.pages.createPage(user.id, { name: body?.name, kind: body?.kind });
  }

  @Get('pages')
  list(@CurrentUser() user: SessionUser) {
    return this.pages.listPages(user.id);
  }

  @Get('pages/:id')
  detail(@CurrentUser() user: SessionUser, @Param('id', PAGE_ID) id: string) {
    return this.pages.getPage(user.id, id);
  }

  @Post('pages/:id/admins')
  @HttpCode(200)
  async addAdmin(
    @CurrentUser() user: SessionUser,
    @Param('id', PAGE_ID) id: string,
    @Body() body: { userId?: unknown } | undefined,
  ) {
    if (typeof body?.userId !== 'string' || !body.userId) throw invalid('Thiếu mã người dùng cần gán.');
    await this.pages.addPageAdmin(user.id, id, body.userId);
    return { ok: true };
  }

  @Post('pages/:id/posts')
  post(
    @CurrentUser() user: SessionUser,
    @Param('id', PAGE_ID) id: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    return this.pages.createPagePost(user.id, id, { topic: body?.topic, body: body?.body, imageIds: body?.imageIds });
  }

  @Get('pages/:id/posts')
  posts(@CurrentUser() user: SessionUser, @Param('id', PAGE_ID) id: string, @PageQuery() page: PageOptions) {
    return this.pages.listPagePosts(user.id, id, page);
  }

  @Post('pages/:id/events')
  createEvent(
    @CurrentUser() user: SessionUser,
    @Param('id', PAGE_ID) id: string,
    @Body() body: Record<string, unknown> | undefined,
  ) {
    return this.events.createEvent(user.id, id, { title: body?.title, place: body?.place, startsAt: body?.startsAt });
  }

  @Get('pages/:id/events')
  listEvents(@CurrentUser() user: SessionUser, @Param('id', PAGE_ID) id: string, @PageQuery() page: PageOptions) {
    return this.events.listPageEvents(user.id, id, page);
  }

  @Post('events/:id/attend')
  @HttpCode(200)
  attend(@CurrentUser() user: SessionUser, @Param('id', EVENT_ID) id: string) {
    return this.events.attend(user.id, id, true);
  }

  @Delete('events/:id/attend')
  @HttpCode(200)
  unattend(@CurrentUser() user: SessionUser, @Param('id', EVENT_ID) id: string) {
    return this.events.attend(user.id, id, false);
  }
}
