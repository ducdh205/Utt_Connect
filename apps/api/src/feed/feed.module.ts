import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { UsersModule } from '../users/users.module';
import { EventsService } from './events.service';
import { FeedController } from './feed.controller';
import { PagesController } from './pages.controller';
import { PagesService } from './pages.service';
import { FeedService } from './feed.service';

@Module({
  imports: [UsersModule, ChatModule],
  controllers: [FeedController, PagesController],
  providers: [FeedService, PagesService, EventsService],
  exports: [FeedService, PagesService, EventsService],
})
export class FeedModule {}
