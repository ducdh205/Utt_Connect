import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { NotificationsService } from '../services/notifications/notifications.service';
import { NotifySettingsService } from '../services/notifications/notify-settings.service';
import { PushService } from '../services/notifications/push.service';
import { type PageOptions } from '../utils/pagination';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions) {
    return this.notifications.list(user.id, page);
  }

  @Post(':id/read')
  @HttpCode(200)
  async read(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    await this.notifications.markRead(user.id, id);
    return { ok: true };
  }
}

@Controller('me/notification-settings')
export class NotifySettingsController {
  constructor(private readonly settings: NotifySettingsService) {}

  @Get()
  get(@CurrentUser() user: SessionUser) {
    return this.settings.get(user.id);
  }

  /** Đổi mức của một loại; trả về mọi lựa chọn sau khi đổi. */
  @Patch()
  async set(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    await this.settings.set(user.id, body);
    return this.settings.get(user.id);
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
