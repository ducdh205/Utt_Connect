import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { AttachmentsService } from './attachments.service';
import { ChatController, MessagesController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { MembershipService } from './membership.service';
import { PollsController } from './polls.controller';
import { PollsService } from './polls.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { UploadsController } from './uploads.controller';

/** ClassesService (module classes, toàn cục) cung cấp thông tin lớp; chat không truy vấn bảng lớp hay người dùng. */
@Module({
  imports: [UsersModule, AuthModule],
  controllers: [ChatController, MessagesController, PollsController, UploadsController, SearchController],
  providers: [ChatService, ChatGateway, MembershipService, AttachmentsService, SearchService, PollsService],
  exports: [ChatService, MembershipService, ChatGateway, AttachmentsService],
})
export class ChatModule {}
