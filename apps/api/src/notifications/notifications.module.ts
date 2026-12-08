import { Global, Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { UsersModule } from '../users/users.module';
import { NotificationsController, PushController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushProcessor } from './push.processor';
import { PushService, WEB_PUSH_SENDER, WebPushSender } from './push.service';

/** Toàn cục để module khác (lớp, và các việc sau) gọi `NotificationsService.notify` mà không phải import. */
@Global()
@Module({
  imports: [ChatModule, UsersModule],
  controllers: [NotificationsController, PushController],
  providers: [NotificationsService, PushService, PushProcessor, { provide: WEB_PUSH_SENDER, useClass: WebPushSender }],
  exports: [NotificationsService, PushService],
})
export class NotificationsModule {}
