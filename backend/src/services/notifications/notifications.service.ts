import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  CHAT_EVENTS,
  SOCKET_EVENTS,
  type ChatMessageCreatedEvent,
  type NotificationDto,
  type NotificationPayload,
  type Page,
} from '@utt/shared';
import type { Queue } from 'bullmq';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { NOTIFICATIONS_QUEUE } from '../../config/queues';
import type { Notification } from '../../generated/prisma/client';
import { unique } from '../../utils/collections';
import { errorMessage, errorStack, notFound } from '../../utils/errors';
import { clampLimit, NEWEST_FIRST, olderThan, paginate, type PageOptions } from '../../utils/pagination';
import { msUntilQuietEnds } from '../../utils/quiet-hours';
import { ChatAccessService } from '../chat/chat-access.service';
import { ChatGateway } from '../chat/chat.gateway';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { NotifySettingsService } from './notify-settings.service';

/** Bài mới của nhóm mà người nhận chưa đọc thì cộng dồn vào một thông báo, và chỉ đẩy ra màn hình một lần. */
export const GROUP_POST = 'group.post_new';

export interface NotifyContext {
  /** Hội nhóm mà thông báo này thuộc về, để theo mức đã chọn cho nhóm. Thiếu thì vẫn gửi. */
  groupId?: string;
  /** Người gây ra thông báo: ai chặn nhau với họ thì không nhận. Việc của lớp và việc quản lý nhóm thì đừng truyền. */
  actorId?: string;
}

export const PUSH_JOB = 'push';
export const PUSH_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: true,
  removeOnFail: 100,
};
export interface PushJobData {
  userId: string;
  notificationId: string;
}

const toDto = (n: Notification): NotificationDto => ({
  id: n.id,
  type: n.type,
  payload: n.payload as unknown as NotificationPayload,
  readAt: n.readAt?.toISOString() ?? null,
  createdAt: n.createdAt.toISOString(),
});

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: ChatGateway,
    private readonly access: ChatAccessService,
    private readonly users: UsersService,
    private readonly settings: NotifySettingsService,
    private readonly safety: SafetyService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  /**
   * Ghi Notification cho từng người (bỏ trùng, bỏ người đã tắt loại này hay chặn nhau với `actorId`), phát
   * `notification:new` tới `user:<id>`, rồi đưa job `push` vào hàng đợi cho người chọn báo ra màn hình.
   * `payload` nên có `{title, body, url}` (hiển thị và mở khi bấm). Lỗi socket hay hàng đợi chỉ ghi log, thông báo vẫn nằm trong DB.
   */
  async notify(
    userIds: string[],
    type: string,
    payload: object,
    { groupId, actorId }: NotifyContext = {},
  ): Promise<void> {
    const blocked = actorId ? await this.safety.blockedWith(actorId) : [];
    const levels = await this.settings.levelsFor(
      unique(userIds).filter((id) => !blocked.includes(id)),
      type,
      groupId,
    );
    const ids = [...levels.keys()].filter((id) => levels.get(id) !== 'OFF');
    if (ids.length === 0) return;
    // Nằm trong payload để lúc đẩy hỏi lại được mức của nhóm và việc chặn nhau.
    const data = { ...payload, ...(groupId && { groupId }), ...(actorId && { actorId }) };
    const rows =
      type === GROUP_POST
        ? await this.stackGroupPost(ids, data)
        : await this.prisma.notification.createManyAndReturn({
            data: ids.map((userId) => ({ userId, type, payload: data })),
          });
    for (const n of rows) this.emit(n);
    await this.queuePush(rows.filter((n) => levels.get(n.userId) === 'PUSH' && !n.pushedAt));
  }

  /**
   * Còn thông báo bài mới chưa đọc của nhóm đó thì tăng `count` ngay trên dòng ấy, chưa có thì thêm dòng. Chỉ mục duy nhất
   * trong CSDL giữ cho hai bài lên cùng lúc không thành hai dòng; dòng vừa được đọc thì không tính là chưa đọc nữa.
   * Đã cộng dồn thì không còn là của riêng ai nên bỏ `actorId`.
   */
  private stackGroupPost(userIds: string[], payload: object): Promise<Notification[]> {
    const now = new Date().toISOString().slice(0, -1);
    // Sắp theo người nhận để hai lệnh cùng lúc không khóa chéo nhau.
    return this.prisma.$queryRaw<Notification[]>`
      INSERT INTO "Notification" AS n ("id", "createdAt", "userId", "type", "payload")
      SELECT gen_random_uuid()::text, ${now}::timestamp, u, ${GROUP_POST}, ${JSON.stringify(payload)}::jsonb
      FROM unnest(${userIds}::text[]) AS u ORDER BY u
      ON CONFLICT ("userId", ("payload"->>'groupId')) WHERE "type" = 'group.post_new' AND "readAt" IS NULL
      DO UPDATE SET "createdAt" = EXCLUDED."createdAt", "payload" = EXCLUDED."payload" - 'actorId' || jsonb_build_object(
        'count', (n."payload"->>'count')::int + 1,
        'title', concat(EXCLUDED."payload"->>'groupName', ' có ', (n."payload"->>'count')::int + 1, ' bài mới'),
        'body', 'Bấm để xem nhóm.',
        'url', concat('/groups/', EXCLUDED."payload"->>'groupId'))
      RETURNING n.*`;
  }

  private emit(n: Notification): void {
    try {
      this.gateway.emitToUser(n.userId, SOCKET_EVENTS.serverToClient.notificationNew, toDto(n));
    } catch (e) {
      this.logger.warn(`Không phát được notification:new: ${errorMessage(e)}`);
    }
  }

  /**
   * Giờ yên lặng: vẫn có Notification trong ứng dụng, chỉ bỏ bước đẩy Web Push. Riêng việc có thời hạn (`expiresAt`) mà
   * hết giờ yên lặng vẫn còn kịp thì chờ tới lúc đó mới đẩy.
   */
  async queuePush(rows: Notification[]): Promise<void> {
    try {
      const now = this.clock.now();
      const users = await this.users.findByIds(rows.map((n) => n.userId));
      const waits = new Map(users.map((u) => [u.id, msUntilQuietEnds(u, now)]));
      const jobs = rows.flatMap((n) => {
        const delay = waits.get(n.userId) ?? 0;
        const { expiresAt } = n.payload as { expiresAt?: string };
        if (delay > 0 && !(expiresAt && now.getTime() + delay < Date.parse(expiresAt))) return [];
        return {
          name: PUSH_JOB,
          data: { userId: n.userId, notificationId: n.id } satisfies PushJobData,
          opts: {
            ...PUSH_JOB_OPTIONS,
            delay,
            // Các bài lên cùng lúc dùng chung một job, để không có hai lần đẩy chạy song song.
            ...(n.type === GROUP_POST && { deduplication: { id: `group-post-${n.id}`, keepLastIfActive: true } }),
          },
        };
      });
      if (jobs.length > 0) await this.queue.addBulk(jobs);
    } catch (e) {
      this.logger.error(`Không đưa được job push vào hàng đợi: ${errorMessage(e)}`);
    }
  }

  /** Mới nhất trước; cursor = id thông báo cuối của trang trước. */
  async list(userId: string, opts: PageOptions = {}): Promise<Page<NotificationDto> & { unreadCount: number }> {
    const limit = clampLimit(opts.limit, 30, 100);
    const anchor = opts.cursor
      ? await this.prisma.notification.findFirst({ where: { id: opts.cursor, userId } })
      : null;
    if (opts.cursor && !anchor) throw notFound('Không tìm thấy thông báo mốc.');
    const rows = await this.prisma.notification.findMany({
      where: { userId, ...(anchor && olderThan(anchor)) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
    });
    const page = paginate(rows, limit, (n) => n.id);
    const unreadCount = await this.prisma.notification.count({ where: { userId, readAt: null } });
    return { items: page.items.map(toDto), nextCursor: page.nextCursor, unreadCount };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const n = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!n) throw notFound('Không tìm thấy thông báo.');
    if (!n.readAt)
      await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  }

  /** Người này đã có thông báo loại `type` cho lớp `sectionId` chưa (dùng để nhắc đúng một lần). */
  async existsForSection(userId: string, type: string, sectionId: string): Promise<boolean> {
    return (
      (await this.prisma.notification.count({
        where: { userId, type, payload: { path: ['sectionId'], equals: sectionId } },
      })) > 0
    );
  }

  /** Tin mới ở kênh ANNOUNCEMENT của lớp: thông báo cho mọi thành viên còn lại. */
  @OnEvent(CHAT_EVENTS.messageCreated)
  async onMessageCreated({ message }: ChatMessageCreatedEvent): Promise<void> {
    try {
      const conv = await this.access.getConversationInfo(message.conversationId);
      if (!conv || conv.type !== 'ANNOUNCEMENT' || !conv.sectionId) return;
      const members = await this.access.listActiveMemberIds(conv.id);
      const body = message.body.length > 140 ? `${message.body.slice(0, 137)}...` : message.body;
      await this.notify(
        members.filter((id) => id !== message.sender.id),
        'announcement.new',
        {
          title: conv.title ?? 'Thông báo của lớp',
          body: body || 'Có tệp đính kèm mới.',
          url: `/classes/${conv.sectionId}?tab=announcements`,
          sectionId: conv.sectionId,
          conversationId: conv.id,
          messageId: message.id,
        },
      );
    } catch (e) {
      this.logger.error(`Thông báo cho tin ANNOUNCEMENT lỗi: ${errorStack(e)}`);
    }
  }
}
