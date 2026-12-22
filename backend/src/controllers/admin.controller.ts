import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery, Roles } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { AuditLogService } from '../services/moderation/audit-log.service';
import { AdminService } from '../services/users/admin.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const USER_ID = uuidParam('Không tìm thấy người dùng này.');

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly auditLog: AuditLogService,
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
  audit(@PageQuery() page: PageOptions) {
    return this.auditLog.listAudit(page);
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
  async lock(
    @CurrentUser() user: SessionUser,
    @Param('id', USER_ID) id: string,
    @Body() body: { reason?: unknown } | undefined,
  ) {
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
  changeRole(
    @CurrentUser() user: SessionUser,
    @Param('id', USER_ID) id: string,
    @Body() body: { role?: unknown } | undefined,
  ) {
    return this.admin.changeRole(user.id, id, body?.role);
  }
}
