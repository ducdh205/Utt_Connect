import { Global, Module } from '@nestjs/common';
import { AUDIT } from '../common/audit';
import { ChatModule } from '../chat/chat.module';
import { DocumentsModule } from '../documents/documents.module';
import { FeedModule } from '../feed/feed.module';
import { UsersModule } from '../users/users.module';
import { ModerationController, SafetyController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { SafetyService } from './safety.service';

/**
 * Toàn cục: SafetyService (chặn, hạn chế, nhật ký, đếm hoạt động) phụ thuộc DB/Redis nên chat, feed, users
 * dùng được mà không vòng phụ thuộc; port AUDIT của Việc 3 trỏ vào SafetyService. NotificationsModule (toàn cục) cung cấp thông báo.
 */
@Global()
@Module({
  imports: [UsersModule, ChatModule, FeedModule, DocumentsModule],
  controllers: [SafetyController, ModerationController],
  providers: [SafetyService, ModerationService, { provide: AUDIT, useExisting: SafetyService }],
  exports: [SafetyService, ModerationService, AUDIT],
})
export class ModerationModule {}
