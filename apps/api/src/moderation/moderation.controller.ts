import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import type { ReportTargetType } from '@utt/shared';
import type { Response } from 'express';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { Roles } from '../common/decorators/roles';
import { AppError } from '../common/errors';
import { ModerationService } from './moderation.service';

type Json = Record<string, unknown> | undefined;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const noteOf = (b: Json): string | undefined => (typeof b?.note === 'string' ? b.note : undefined);
const RESTRICTION_ID = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy hạn chế này.') });
const REPORT_ID = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo này.') });

/** Báo cáo và chặn: mọi người dùng đã đăng nhập. */
@Controller()
export class SafetyController {
  constructor(private readonly moderation: ModerationService) {}

  @Post('reports')
  report(@CurrentUser() user: SessionUser, @Body() body: Json) {
    return this.moderation.report(user.id, str(body?.targetType) as ReportTargetType, str(body?.targetId), str(body?.reason));
  }

  @Get('blocks')
  blocks(@CurrentUser() user: SessionUser) {
    return this.moderation.listBlocked(user.id);
  }

  /** 201 khi mới chặn, 200 khi đã chặn từ trước. */
  @Post('blocks')
  async block(@CurrentUser() user: SessionUser, @Body() body: Json, @Res({ passthrough: true }) res: Response) {
    const { created } = await this.moderation.block(user.id, str(body?.userId));
    res.status(created ? 201 : 200);
    return { ok: true };
  }

  @Delete('blocks/:userId')
  @HttpCode(200)
  async unblock(@CurrentUser() user: SessionUser, @Param('userId') userId: string) {
    await this.moderation.unblock(user.id, userId);
    return { ok: true };
  }
}

/** Hàng đợi kiểm duyệt: MODERATOR và ADMIN. */
@Controller('moderation')
@Roles('MODERATOR', 'ADMIN')
export class ModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get('reports')
  list(@Query('status') status?: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.moderation.listReports({ status: status || undefined, cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Get('reports/:id/context')
  context(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string) {
    return this.moderation.getContext(user.id, id);
  }

  @Post('reports/:id/hide')
  @HttpCode(200)
  hide(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: Json) {
    return this.moderation.hideTarget(user.id, id, noteOf(body));
  }

  @Post('reports/:id/restrict')
  @HttpCode(200)
  restrictAuthor(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: Json) {
    return this.moderation.restrictAuthor(user.id, id, { feature: body?.feature, until: body?.until, durationHours: body?.durationHours, hide: body?.hide }, noteOf(body));
  }

  @Post('reports/:id/unhide')
  @HttpCode(200)
  unhide(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: Json) {
    return this.moderation.unhideTarget(user.id, id, noteOf(body));
  }

  @Post('reports/:id/dismiss')
  @HttpCode(200)
  dismiss(@CurrentUser() user: SessionUser, @Param('id', REPORT_ID) id: string, @Body() body: Json) {
    return this.moderation.dismiss(user.id, id, noteOf(body));
  }

  @Get('restrictions')
  restrictions(@Query('userId') userId?: string) {
    return this.moderation.listRestrictions({ userId: userId || undefined });
  }

  @Delete('restrictions/:id')
  @HttpCode(200)
  async lift(@CurrentUser() user: SessionUser, @Param('id', RESTRICTION_ID) id: string) {
    await this.moderation.liftRestriction(user.id, id);
    return { ok: true };
  }

  @Post('restrictions')
  async restrict(@CurrentUser() user: SessionUser, @Body() body: Json) {
    await this.moderation.restrict(user.id, str(body?.userId), body?.feature as never, this.moderation.untilFrom({ until: body?.until, durationHours: body?.durationHours }) as never);
    return { ok: true };
  }
}
