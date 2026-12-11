import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CHAT_EVENTS, SOCKET_EVENTS, type ChatMessageCreatedEvent, type NotificationDto, type NotificationPayload, type Page } from '@utt/shared';
import type { Queue } from 'bullmq';
import { ChatGateway } from '../chat/chat.gateway';
import { ChatService } from '../chat/chat.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import type { Notification } from '../generated/prisma/client';
import { NOTIFICATIONS_QUEUE } from '../jobs/jobs.module';
import { UsersService } from '../users/users.service';
import { isQuietNow } from './quiet-hours';

export const PUSH_JOB = 'push';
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
    private readonly chat: ChatService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  /**
   * Ghi Notification cho từng người (bỏ trùng), phát `notification:new` tới `user:<id>`, rồi đưa job `push` vào hàng đợi.
   * `payload` nên có `{title, body, url}` (hiển thị và mở khi bấm). Lỗi socket hay hàng đợi chỉ ghi log, thông báo vẫn nằm trong DB.
   */
  async notify(userIds: string[], type: string, payload: object): Promise<void> {
    const ids = [...new Set(userIds)];
    if (ids.length === 0) return;
    const rows = await this.prisma.notification.createManyAndReturn({
      data: ids.map((userId) => ({ userId, type, payload: payload as object })),
    });
    for (const n of rows) {
      try {
        this.gateway.emitToUser(n.userId, SOCKET_EVENTS.serverToClient.notificationNew, toDto(n));
      } catch (e) {
        this.logger.warn(`Không phát được notification:new: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    // Giờ yên lặng: vẫn có Notification trong ứng dụng, chỉ bỏ bước đẩy Web Push.
    try {
      const now = this.clock.now();
      const quiet = new Set((await this.users.findByIds(ids)).filter((u) => isQuietNow(u, now)).map((u) => u.id));
      const pushRows = rows.filter((n) => !quiet.has(n.userId));
      if (pushRows.length === 0) return;
      await this.queue.addBulk(
        pushRows.map((n) => ({
          name: PUSH_JOB,
          data: { userId: n.userId, notificationId: n.id } satisfies PushJobData,
          opts: { attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: 100 },
        })),
      );
    } catch (e) {
      this.logger.error(`Không đưa được job push vào hàng đợi: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async getById(id: string): Promise<NotificationDto | null> {
    const n = await this.prisma.notification.findUnique({ where: { id } });
    return n ? toDto(n) : null;
  }

  /** Mới nhất trước; cursor = id thông báo cuối của trang trước. */
  async list(userId: string, opts: { cursor?: string; limit?: number } = {}): Promise<Page<NotificationDto> & { unreadCount: number }> {
    const limit = Math.min(100, Math.max(1, Math.floor(opts.limit ?? 30)));
    const anchor = opts.cursor ? await this.prisma.notification.findFirst({ where: { id: opts.cursor, userId } }) : null;
    if (opts.cursor && !anchor) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông báo mốc.');
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        ...(anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    const page = paginate(rows, limit, (n) => n.id);
    const unreadCount = await this.prisma.notification.count({ where: { userId, readAt: null } });
    return { items: page.items.map(toDto), nextCursor: page.nextCursor, unreadCount };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const n = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!n) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thông báo.');
    if (!n.readAt) await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  }

  /** Người này đã có thông báo loại `type` cho lớp `sectionId` chưa (dùng để nhắc đúng một lần). */
  async existsForSection(userId: string, type: string, sectionId: string): Promise<boolean> {
    return (await this.prisma.notification.count({ where: { userId, type, payload: { path: ['sectionId'], equals: sectionId } } })) > 0;
  }

  /** Tin mới ở kênh ANNOUNCEMENT của lớp: thông báo cho mọi thành viên còn lại. */
  @OnEvent(CHAT_EVENTS.messageCreated)
  async onMessageCreated({ message }: ChatMessageCreatedEvent): Promise<void> {
    try {
      const conv = await this.chat.getConversationInfo(message.conversationId);
      if (!conv || conv.type !== 'ANNOUNCEMENT' || !conv.sectionId) return;
      const members = await this.chat.listActiveMemberIds(conv.id);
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
      this.logger.error(`Thông báo cho tin ANNOUNCEMENT lỗi: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    }
  }
}
