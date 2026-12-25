import type { Provider } from '@nestjs/common';
import { ENV } from '../config/env';
import { AI_PROVIDER } from './ai/ai-provider';
import { AiService } from './ai/ai.service';
import { createAiProvider } from './ai/create-ai-provider';
import { IngestProcessor } from './ai/ingest.processor';
import { AuthService } from './auth/auth.service';
import { DemoLoginService } from './auth/demo-login.service';
import { DevicesService } from './auth/devices.service';
import { IDENTITY_KEYS, RemoteIdentityKeys } from './auth/identity-keys';
import { SessionService } from './auth/session.service';
import { AttachmentsService } from './chat/attachments.service';
import { ChatAccessService } from './chat/chat-access.service';
import { ChatGateway } from './chat/chat.gateway';
import { ConversationsService } from './chat/conversations.service';
import { MembershipService } from './chat/membership.service';
import { MessageActionsService } from './chat/message-actions.service';
import { MessagesService } from './chat/messages.service';
import { PollsService } from './chat/polls.service';
import { ReadReceiptsService } from './chat/read-receipts.service';
import { SearchService } from './chat/search.service';
import { ClassesService } from './classes/classes.service';
import { DeadlinesService } from './classes/deadlines.service';
import { GroupsService } from './classes/groups.service';
import { LifecycleProcessor } from './classes/lifecycle.processor';
import { LifecycleService } from './classes/lifecycle.service';
import { RosterApplyService } from './classes/roster-apply.service';
import { RosterPreviewService } from './classes/roster-preview.service';
import { CommunityAccessService } from './community/community-access.service';
import { CommunityPostsService } from './community/community-posts.service';
import { CommunitySavesService } from './community/community-saves.service';
import { PointsService } from './community/points.service';
import { DemoClockSync } from './demo/demo-clock-sync';
import { DocumentsService } from './documents/documents.service';
import { CommentsService } from './feed/comments.service';
import { EventsService } from './feed/events.service';
import { PagesService } from './feed/pages.service';
import { PostsService } from './feed/posts.service';
import { ReactionsService } from './feed/reactions.service';
import { GroupAccessService } from './groups/group-access.service';
import { GroupMembersService } from './groups/group-members.service';
import { GroupPostsService } from './groups/group-posts.service';
import { SocialGroupsService } from './groups/social-groups.service';
import { ChatExportService } from './learning/chat-export.service';
import { CourseAccessService } from './learning/course-access.service';
import { CourseReviewsService } from './learning/course-reviews.service';
import { QuestionsService } from './learning/questions.service';
import { ListingsService } from './market/listings.service';
import { SalesService } from './market/sales.service';
import { AuditLogService } from './moderation/audit-log.service';
import { BlocksService } from './moderation/blocks.service';
import { ReportTargetsService } from './moderation/report-targets.service';
import { ReportsService } from './moderation/reports.service';
import { RestrictionsService } from './moderation/restrictions.service';
import { SafetyService } from './moderation/safety.service';
import { MessagePushService } from './notifications/message-push.service';
import { NotificationsService } from './notifications/notifications.service';
import { NotifySettingsService } from './notifications/notify-settings.service';
import { PushProcessor } from './notifications/push.processor';
import { PushService, WEB_PUSH_SENDER, WebPushSender } from './notifications/push.service';
import { AdminService } from './users/admin.service';
import { ProfilesService } from './users/profiles.service';
import { UsersService } from './users/users.service';

/** Mọi service của ứng dụng, chia theo khối tính năng. Service mới phải thêm vào đây thì mới dùng được. */
export const SERVICES: Provider[] = [
  // Đăng nhập
  AuthService,
  DemoLoginService,
  SessionService,
  DevicesService,
  { provide: IDENTITY_KEYS, useClass: RemoteIdentityKeys },
  // Người dùng
  UsersService,
  ProfilesService,
  AdminService,
  // Lớp học phần
  ClassesService,
  GroupsService,
  DeadlinesService,
  RosterPreviewService,
  RosterApplyService,
  LifecycleService,
  LifecycleProcessor,
  // Trò chuyện
  ChatAccessService,
  ConversationsService,
  MessagesService,
  MessageActionsService,
  ReadReceiptsService,
  MembershipService,
  PollsService,
  AttachmentsService,
  SearchService,
  ChatGateway,
  // Thông báo
  NotificationsService,
  NotifySettingsService,
  PushService,
  MessagePushService,
  PushProcessor,
  { provide: WEB_PUSH_SENDER, useClass: WebPushSender },
  // Bảng tin và trang chính thức
  PostsService,
  CommentsService,
  ReactionsService,
  PagesService,
  EventsService,
  // Hội nhóm do người dùng tự lập
  GroupAccessService,
  SocialGroupsService,
  GroupMembersService,
  GroupPostsService,
  // Tài liệu, hỏi đáp, kinh nghiệm môn học
  DocumentsService,
  CourseAccessService,
  QuestionsService,
  CourseReviewsService,
  ChatExportService,
  // Trợ lý AI của môn học
  AiService,
  IngestProcessor,
  { provide: AI_PROVIDER, inject: [ENV], useFactory: createAiProvider },
  // Chợ và cộng đồng
  ListingsService,
  SalesService,
  CommunityAccessService,
  CommunityPostsService,
  CommunitySavesService,
  PointsService,
  // An toàn và kiểm duyệt
  SafetyService,
  BlocksService,
  RestrictionsService,
  ReportsService,
  ReportTargetsService,
  AuditLogService,
];

/** Chỉ có khi DEMO_MODE=true. */
export const DEMO_SERVICES: Provider[] = [DemoClockSync];
