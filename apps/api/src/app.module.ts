import { DynamicModule, Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { AiModule } from './ai/ai.module';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { ClassesModule } from './classes/classes.module';
import { DocumentsModule } from './documents/documents.module';
import { FeedModule } from './feed/feed.module';
import { DevModule } from './dev/dev.module';
import { LearningModule } from './learning/learning.module';
import { MarketModule } from './market/market.module';
import { CommunityModule } from './community/community.module';
import { JobsModule } from './jobs/jobs.module';
import { ModerationModule } from './moderation/moderation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { UsersModule } from './users/users.module';
import { CommonModule } from './common/common.module';
import { ENV, type Env } from './config/env';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [EventEmitterModule.forRoot(), CommonModule, JobsModule, UsersModule, ClassesModule, ChatModule, DocumentsModule, AiModule, LearningModule, FeedModule, MarketModule, CommunityModule, NotificationsModule, ModerationModule, AuthModule, AdminModule, DevModule.register(env.DEMO_MODE)],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }
}
