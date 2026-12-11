import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.notifications.list(user.id, { cursor: cursor || undefined, limit: parseLimit(limit) });
  }

  @Post(':id/read')
  @HttpCode(200)
  async read(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    await this.notifications.markRead(user.id, id);
    return { ok: true };
  }
}

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('vapid-key')
  vapidKey() {
    return { publicKey: this.push.vapidPublicKey() };
  }

  @Post('subscribe')
  @HttpCode(200)
  async subscribe(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    await this.push.subscribe(user.id, body);
    return { ok: true };
  }

  @Delete('subscribe')
  @HttpCode(200)
  async unsubscribe(@CurrentUser() user: SessionUser, @Body() body: { endpoint?: unknown }) {
    await this.push.unsubscribe(user.id, body?.endpoint);
    return { ok: true };
  }
}
