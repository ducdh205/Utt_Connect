import type { Type } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AiController } from './ai.controller';
import { AuthController } from './auth.controller';
import { ConversationsController, MessagesController } from './chat.controller';
import { ClassToolsController } from './class-tools.controller';
import { CoursesController, RostersController, SectionsController } from './classes.controller';
import { CommunityController } from './community.controller';
import { DevController } from './dev.controller';
import { DevicesController } from './devices.controller';
import { DocumentsController } from './documents.controller';
import { FeedController } from './feed.controller';
import { SocialGroupsController } from './groups.controller';
import { HealthController } from './health.controller';
import { LearningController } from './learning.controller';
import { MarketController } from './market.controller';
import { ModerationController, SafetyController } from './moderation.controller';
import { NotificationsController, NotifySettingsController, PushController } from './notifications.controller';
import { PagesController } from './pages.controller';
import { PollsController } from './polls.controller';
import { SearchController } from './search.controller';
import { UploadsController } from './uploads.controller';
import { UsersController } from './users.controller';

/** Mọi controller của ứng dụng. Controller mới phải thêm vào đây thì đường dẫn API mới tồn tại. */
export const CONTROLLERS: Type[] = [
  HealthController,
  AuthController,
  DevicesController,
  UsersController,
  AdminController,
  SectionsController,
  CoursesController,
  RostersController,
  ClassToolsController,
  ConversationsController,
  MessagesController,
  PollsController,
  UploadsController,
  SearchController,
  NotificationsController,
  NotifySettingsController,
  PushController,
  FeedController,
  PagesController,
  SocialGroupsController,
  DocumentsController,
  LearningController,
  AiController,
  MarketController,
  CommunityController,
  SafetyController,
  ModerationController,
];

/** Chỉ có khi DEMO_MODE=true. */
export const DEMO_CONTROLLERS: Type[] = [DevController];
