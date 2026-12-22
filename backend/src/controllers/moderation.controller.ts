import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, PageQuery, Roles } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { BlocksService } from '../services/moderation/blocks.service';
import { ReportsService } from '../services/moderation/reports.service';
import { RestrictionsService } from '../services/moderation/restrictions.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

type JsonBody = Record<string, unknown> | undefined;
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const noteOf = (body: JsonBody): string | undefined => (typeof body?.note === 'string' ? body.note : undefined);
const REPORT_ID = uuidParam('Không tìm thấy báo cáo này.');
const RESTRICTION_ID = uuidParam('Không tìm thấy hạn chế này.');

/** Báo cáo và chặn: mọi người dùng đã đăng nhập. */
@Controller()
export class SafetyController {
  constructor(
    private readonly reports: ReportsService,
    private readonly blocks: BlocksService,
  ) {}

  @Post('reports')
  report(@CurrentUser() user: SessionUser, @Body() body: JsonBody) {
    return this.reports.report(user.id, {
      targetType: textOf(body?.targetType),
      targetId: textOf(body?.targetId),
      reason: textOf(body?.reason),
    });
  }

  @Get('blocks')
  listBlocked(@CurrentUser() user: SessionUser) {
    return this.blocks.listBlocked(user.id);
  }

  /** 201 khi mới chặn, 200 khi đã chặn từ trước. */
  @Post('blocks')
  async block(@CurrentUser() user: SessionUser, @Body() body: JsonBody, @Res({ passthrough: true }) res: Response) {
    const { created } = await this.blocks.block(user.id, textOf(body?.userId));
    res.status(created ? 201 : 200);
    return { ok: true };
  }

  @Delete('blocks/:userId')
  @HttpCode(200)
  async unblock(@CurrentUser() user: SessionUser, @Param('userId') userId: string) {
    await this.blocks.unblock(user.id, userId);
    return { ok: true };
  }
}

/** Hàng đợi kiểm duyệt: người điều hành và quản trị viên. */
@Controller('moderation')
@Roles('MODERATOR', 'ADMIN')
export class ModerationController {
  constructor(
    private readonly reports: ReportsService,
    private readonly restrictions: RestrictionsService,
  ) {}

  @Get('reports')
  list(@PageQuery() page: PageOptions, @Query('status') status?: string) {
    return this.reports.listReports({ ...page, status: status || undefined });
  }

  @Get('reports/:id/context')
  context(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string) {
    return this.reports.getContext(user.id, id);
  }

  @Post('reports/:id/hide')
  @HttpCode(200)
  hide(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: JsonBody) {
    return this.reports.hideTarget(user.id, id, noteOf(body));
  }

  @Post('reports/:id/restrict')
  @HttpCode(200)
  restrictAuthor(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: JsonBody) {
    return this.reports.restrictAuthor(user.id, id, body ?? {}, noteOf(body));
  }

  @Post('reports/:id/unhide')
  @HttpCode(200)
  unhide(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: JsonBody) {
    return this.reports.unhideTarget(user.id, id, noteOf(body));
  }

  @Post('reports/:id/dismiss')
  @HttpCode(200)
  dismiss(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: JsonBody) {
    return this.reports.dismiss(user.id, id, noteOf(body));
  }

  @Get('restrictions')
  listRestrictions(@Query('userId') userId?: string) {
    return this.restrictions.listRestrictions({ userId });
  }

  @Post('restrictions')
  async restrict(@CurrentUser() user: SessionUser, @Body() body: JsonBody) {
    await this.restrictions.restrict(user.id, textOf(body?.userId), body ?? {});
    return { ok: true };
  }

  @Delete('restrictions/:id')
  @HttpCode(200)
  async lift(@CurrentUser() user: SessionUser, @Param('id', RESTRICTION_ID) id: string) {
    await this.restrictions.liftRestriction(user.id, id);
    return { ok: true };
  }
}
