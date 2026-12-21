import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { Roles } from '../common/decorators/roles';
import { AppError } from '../common/errors';
import { ModerationService } from '../moderation/moderation.service';
import { AdminService } from './admin.service';

const USER_ID = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.') });

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly moderation: ModerationService,
  ) {}

  @Get('ping')
  ping() {
    return { ok: true };
  }

  @Get('stats')
  stats() {
    return this.admin.stats();
  }

  @Get('audit')
  audit(@Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.moderation.listAudit({ cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Get('pending-users')
  pending() {
    return this.admin.pendingUsers();
  }

  @Get('users')
  users(@CurrentUser() user: SessionUser, @Query('q') q?: string) {
    return this.admin.searchUsers(user.id, typeof q === 'string' ? q : '');
  }

  @Post('users/:id/approve')
  @HttpCode(200)
  async approve(@CurrentUser() user: SessionUser, @Param('id', USER_ID) id: string) {
    await this.admin.approve(user.id, id);
    return { ok: true };
  }

  @Post('users/:id/lock')
  @HttpCode(200)
  async lock(@CurrentUser() user: SessionUser, @Param('id', USER_ID) id: string, @Body() body: { reason?: unknown } | undefined) {
    await this.admin.lock(user.id, id, typeof body?.reason === 'string' ? body.reason : undefined);
    return { ok: true };
  }

  @Post('users/:id/unlock')
  @HttpCode(200)
  async unlock(@CurrentUser() user: SessionUser, @Param('id', USER_ID) id: string) {
    await this.admin.unlock(user.id, id);
    return { ok: true };
  }

  @Patch('users/:id/role')
  changeRole(@CurrentUser() user: SessionUser, @Param('id', USER_ID) id: string, @Body() body: { role?: unknown } | undefined) {
    return this.admin.changeRole(user.id, id, body?.role);
  }
}
