import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMessageCreatedEvent } from '@utt/shared';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../config/prisma.service';
import { NOTIFICATIONS_QUEUE } from '../../config/queues';
import { RedisService } from '../../config/redis.service';
import { errorMessage } from '../../utils/errors';
import { ChatAccessService } from '../chat/chat-access.service';
import { ConversationsService } from '../chat/conversations.service';
import { SafetyService } from '../moderation/safety.service';
import { PUSH_JOB_OPTIONS } from './notifications.service';
import { NotifySettingsService } from './notify-settings.service';
import { PushService } from './push.service';

export const MESSAGE_PUSH_JOB = 'message-push';
export interface MessagePushJobData {
  conversationId: string;
  userId: string;
}

const TYPE = 'message.new';
/** Chờ một chút: người nhận đang mở hội thoại thì tin đã được đọc trước khi đẩy. */
const WAIT_MS = 10_000;
/** Đã đẩy mà người nhận chưa đọc thì chừng này giây sau mới đẩy tiếp cho hội thoại đó. */
const REPEAT_AFTER_SECONDS = 30 * 60;

/** Báo tin nhắn riêng ra màn hình. Không ghi Notification; nội dung tin không có trong gói đẩy hay nhật ký. */
@Injectable()
export class MessagePushService {
  private readonly logger = new Logger(MessagePushService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly access: ChatAccessService,
    private readonly conversations: ConversationsService,
    private readonly safety: SafetyService,
    private readonly settings: NotifySettingsService,
    private readonly pusher: PushService,
    @Inject(NOTIFICATIONS_QUEUE) private readonly queue: Queue,
  ) {}

  @OnEvent(CHAT_EVENTS.messageCreated)
  async onMessageCreated({ message }: ChatMessageCreatedEvent): Promise<void> {
    const { conversationId, sender } = message;
    try {
      if ((await this.access.getConversationInfo(conversationId))?.type !== 'DIRECT') return;
      const members = await this.access.listActiveMemberIds(conversationId);
      for (const userId of members.filter((id) => id !== sender.id)) {
        await this.queue.add(MESSAGE_PUSH_JOB, { conversationId, userId } satisfies MessagePushJobData, {
          ...PUSH_JOB_OPTIONS,
          delay: WAIT_MS,
          // Nhiều tin liền nhau chung một job; tin tới lúc job đang chạy thì có job mới ngay khi job đó xong.
          deduplication: { id: `dm-${conversationId}-${userId}`, keepLastIfActive: true },
        });
      }
    } catch (e) {
      this.logger.error(`Không đưa được job đẩy tin nhắn vào hàng đợi: ${errorMessage(e)}`);
    }
  }

  async push({ conversationId, userId }: MessagePushJobData): Promise<void> {
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true, lastReadMessageId: true, user: { select: { name: true } } },
    });
    const me = members.find((m) => m.userId === userId);
    const peer = members.find((m) => m.userId !== userId);
    if (!me || !peer) return;
    if ((await this.conversations.countUnread(userId, conversationId, me.lastReadMessageId)) === 0) return;
    if ((await this.settings.levelsFor([userId], TYPE)).get(userId) !== 'PUSH') return;
    if (await this.safety.isBlocked(userId, peer.userId)) return;

    // Nhớ lần đẩy trước ứng với tin đã đọc nào: đọc thêm rồi thì tin mới lại đẩy ngay.
    const key = `dmpush:${conversationId}:${userId}`;
    const readUpTo = me.lastReadMessageId ?? '';
    if ((await this.redis.client.get(key)) === readUpTo) return;
    const sent = await this.pusher.send(userId, {
      title: `${peer.user.name} vừa nhắn cho bạn`,
      body: '',
      url: `/chat/${conversationId}`,
      type: TYPE,
      tag: `dm-${conversationId}`,
    });
    if (sent > 0) await this.redis.client.set(key, readUpTo, 'EX', REPEAT_AFTER_SECONDS);
  }
}
