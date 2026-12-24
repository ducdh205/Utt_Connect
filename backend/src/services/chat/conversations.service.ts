import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMemberAddedEvent, type ConversationDto, type Page } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import type { Conversation } from '../../generated/prisma/client';
import { WITH_ATTACHMENTS } from '../../models/chat.model';
import { avatarUrlOf } from '../../models/user.model';
import { unique } from '../../utils/collections';
import { forbidden, invalid, notFound } from '../../utils/errors';
import { clampLimit, newerThan, NEWEST_FIRST, paginate, type PageOptions } from '../../utils/pagination';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { ProfilesService } from '../users/profiles.service';
import { UsersService } from '../users/users.service';
import { MessagesService } from './messages.service';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

/** Mở hội thoại riêng và liệt kê hội thoại của một người. */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessagesService,
    private readonly users: UsersService,
    private readonly profiles: ProfilesService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
  ) {}

  /** Mở hoặc dùng lại hội thoại riêng. `bypassPolicy`: bỏ qua cài đặt nhận tin của người nhận, nhưng vẫn tôn trọng chặn. */
  async openDirect(fromId: string, toId: string, { bypassPolicy = false } = {}): Promise<ConversationDto> {
    if (fromId === toId) throw invalid('Bạn không thể nhắn tin cho chính mình.');
    const to = await this.users.findById(toId);
    if (to?.status !== 'ACTIVE') throw notFound('Không tìm thấy người dùng này.');
    if (await this.safety.isBlocked(fromId, toId)) throw forbidden('Bạn không thể nhắn tin cho người này.');
    if (!bypassPolicy && !(await this.profiles.canMessage(fromId, toId)))
      throw forbidden('Người này không nhận tin nhắn từ bạn.');

    const lockKey = `direct:${[fromId, toId].sort().join(':')}`;
    const { conv, joined } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const found = await tx.conversation.findFirst({
        where: {
          type: 'DIRECT',
          AND: [{ members: { some: { userId: fromId } } }, { members: { some: { userId: toId } } }],
        },
      });
      if (!found) {
        const created = await tx.conversation.create({
          data: { type: 'DIRECT', members: { create: [{ userId: fromId }, { userId: toId }] } },
        });
        return { conv: created, joined: [fromId, toId] };
      }
      const rejoined = await tx.conversationMember.updateMany({
        where: { conversationId: found.id, userId: fromId, leftAt: { not: null } },
        data: { leftAt: null },
      });
      return { conv: found, joined: rejoined.count > 0 ? [fromId] : [] };
    });
    // Sau khi commit: socket đang nối của người mới vào phải được thêm vào phòng.
    for (const userId of joined)
      this.events.emit(CHAT_EVENTS.memberAdded, { conversationId: conv.id, userId } satisfies ChatMemberAddedEvent);
    return (await this.toDtos(fromId, [conv]))[0];
  }

  /** Nhắn riêng cho tác giả một bài Cộng đồng: đã đăng bài thì ai xem cũng nhắn được, trừ khi chặn nhau. */
  async contactAuthor(userId: string, authorId: string): Promise<ConversationDto> {
    if (authorId === userId) throw invalid('Đây là bài của bạn, không thể tự nhắn tin cho mình.');
    return this.openDirect(userId, authorId, { bypassPolicy: true });
  }

  /** Hội thoại có tin mới nhất đứng trước. */
  async listConversations(userId: string, opts: PageOptions = {}): Promise<Page<ConversationDto>> {
    const limit = clampLimit(opts.limit, DEFAULT_LIMIT, MAX_LIMIT);
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId, leftAt: null },
      include: { conversation: true },
    });
    const items = await this.toDtos(
      userId,
      memberships.map((m) => m.conversation),
    );
    const sortKey = (c: ConversationDto) => `${c.lastMessage?.createdAt ?? c.createdAt}|${c.id}`;
    items.sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1));
    const start = opts.cursor ? items.findIndex((c) => c.id === opts.cursor) + 1 : 0;
    return paginate(items.slice(start, start + limit + 1), limit, (c) => c.id);
  }

  private async toDtos(userId: string, convs: Conversation[]): Promise<ConversationDto[]> {
    const members = await this.prisma.conversationMember.findMany({
      where: {
        OR: [
          { userId, conversationId: { in: convs.map((c) => c.id) } },
          { conversationId: { in: convs.filter((c) => c.type === 'DIRECT').map((c) => c.id) } },
        ],
      },
    });
    const lastReadId = new Map(
      members.filter((m) => m.userId === userId).map((m) => [m.conversationId, m.lastReadMessageId]),
    );
    const peerId = new Map(members.filter((m) => m.userId !== userId).map((m) => [m.conversationId, m.userId]));
    const peers = await this.users.mapByIds(peerId.values());

    const managed = new Set(await this.classes.listManagedSectionIds(userId));
    const sectionIds = unique(convs.flatMap((c) => c.sectionId ?? []));
    const sections = new Map(
      (await Promise.all(sectionIds.map((id) => this.classes.getSectionBrief(id)))).map((s) => [s.id, s]),
    );

    return Promise.all(
      convs.map(async (c) => {
        const section = c.sectionId ? sections.get(c.sectionId) : undefined;
        const peer = c.type === 'DIRECT' ? peers.get(peerId.get(c.id) ?? '') : undefined;
        const last = await this.prisma.message.findFirst({
          where: { conversationId: c.id, hiddenAt: null },
          orderBy: NEWEST_FIRST,
          include: WITH_ATTACHMENTS,
        });
        return {
          id: c.id,
          type: c.type,
          sectionId: c.sectionId,
          title: c.type === 'DIRECT' ? (peer?.name ?? '') : (c.title ?? ''),
          peer: peer ? { id: peer.id, name: peer.name, avatarUrl: avatarUrlOf(peer) } : null,
          lastMessage: last ? (await this.messages.toMessageDtos([last]))[0] : null,
          unreadCount: await this.countUnread(userId, c.id, lastReadId.get(c.id)),
          readOnly:
            !!section &&
            (section.status === 'ARCHIVED' || (c.type === 'ANNOUNCEMENT' && section.lecturerId !== userId)),
          canPin: !!section && section.status !== 'ARCHIVED' && managed.has(section.id),
          sectionStatus: section?.status ?? null,
          createdAt: c.createdAt.toISOString(),
        };
      }),
    );
  }

  /** Số tin người khác gửi, chưa ẩn, mới hơn tin đã đọc cuối. */
  async countUnread(userId: string, conversationId: string, lastReadMessageId?: string | null): Promise<number> {
    const lastRead = lastReadMessageId
      ? await this.prisma.message.findUnique({ where: { id: lastReadMessageId } })
      : null;
    return this.prisma.message.count({
      where: { conversationId, hiddenAt: null, senderId: { not: userId }, ...(lastRead ? newerThan(lastRead) : {}) },
    });
  }
}
