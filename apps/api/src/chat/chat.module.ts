import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AttachmentsService } from './attachments.service';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { MembershipService } from './membership.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { UploadsController } from './uploads.controller';

/** ClassesService (module classes, toàn cục) cung cấp thông tin lớp; chat không truy vấn bảng lớp hay người dùng. */
@Module({
  imports: [UsersModule],
  controllers: [ChatController, UploadsController, SearchController],
  providers: [ChatService, MembershipService, AttachmentsService, SearchService],
  exports: [ChatService, MembershipService],
})
export class ChatModule {}
