import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { SocialGroupsService } from '../services/groups/social-groups.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const GROUP_ID = uuidParam('Không tìm thấy nhóm này.');

/** Hội nhóm do người dùng tự lập. */
@Controller('groups')
export class SocialGroupsController {
  constructor(private readonly groups: SocialGroupsService) {}

  @Post()
  create(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return this.groups.create(user.id, body);
  }

  @Get()
  discover(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query('q') q?: string) {
    return this.groups.discover(user.id, { ...page, q: typeof q === 'string' ? q : undefined });
  }

  @Get('mine')
  mine(@CurrentUser() user: SessionUser) {
    return this.groups.mine(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string) {
    return this.groups.get(user.id, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: SessionUser, @Param('id', GROUP_ID) id: string, @Body() body: unknown) {
    return this.groups.update(user.id, id, body);
  }

  /** Giải tán là mất hẳn; `name` là tên nhóm gõ lại để xác nhận. */
  @Delete(':id')
  @HttpCode(200)
  async disband(
    @CurrentUser() user: SessionUser,
    @Param('id', GROUP_ID) id: string,
    @Body() body: { name?: unknown } | undefined,
  ) {
    await this.groups.disband(user.id, id, body?.name);
    return { ok: true };
  }
}
