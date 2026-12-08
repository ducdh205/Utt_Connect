import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CHAT_EVENTS,
  SYNC_OVERLAP_MS,
  type ChatMessageCreatedEvent,
  type ConversationDto,
  type MessageDto,
  type Page,
} from '@utt/shared';
import { z } from 'zod';
import { AppError } from '../common/errors';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import type { Attachment, Conversation, Message } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';

const MESSAGE_INVALID = 'Tin nhắn không hợp lệ.';
export const DEFAULT_LIMIT = 30;
export const MAX_LIMIT = 100;

const sendSchema = z.object({
  conversationId: z.string({ error: MESSAGE_INVALID }).min(1, MESSAGE_INVALID),
  clientId: z.string({ error: MESSAGE_INVALID }).min(1, 'Thiếu mã tin nhắn phía máy khách.').max(100, MESSAGE_INVALID),
  body: z.string({ error: MESSAGE_INVALID }).max(4000, 'Tin nhắn dài tối đa 4000 ký tự.'),
  replyToId: z.string({ error: MESSAGE_INVALID }).min(1).nullish(),
  attachmentIds: z.array(z.string({ error: MESSAGE_INVALID }), { error: MESSAGE_INVALID }).max(10, 'Mỗi tin đính kèm tối đa 10 tệp.').optional(),
});

export type SendMessageInput = z.input<typeof sendSchema>;
export interface PageOptions {
  cursor?: string;
  limit?: number;
}
export interface ListMessagesOptions extends PageOptions {
  after?: string;
}

type MessageRow = Message & { attachments: Attachment[] };
type Anchor = { createdAt: Date; id: string };

export const clampLimit = (n: number | undefined) => Math.min(MAX_LIMIT, Math.max(1, Math.floor(n ?? DEFAULT_LIMIT)));
const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === 'P2002';
/** Tin nằm sau anchor theo (createdAt, id). */
const afterAnchor = (a: Anchor) => ({ OR: [{ createdAt: { gt: a.createdAt } }, { createdAt: a.createdAt, id: { gt: a.id } }] });
const beforeAnchor = (a: Anchor) => ({ OR: [{ createdAt: { lt: a.createdAt } }, { createdAt: a.createdAt, id: { lt: a.id } }] });

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  /** Thành viên hiện tại (chưa leftAt) mới được đọc và gửi. Không phải thành viên (hoặc hội thoại không có) → 403. */
  async assertMember(userId: string, conversationId: string): Promise<void> {
    const m = await this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
    if (!m || m.leftAt) throw new AppError(403, 'FORBIDDEN', 'Bạn không còn trong hội thoại này.');
  }

  /** Việc 5 thêm kiểm tra trạng thái lớp và ANNOUNCEMENT, Việc 8 thêm kiểm tra bị hạn chế. */
  async assertCanPost(userId: string, conversationId: string): Promise<void> {
    await this.assertMember(userId, conversationId);
  }

  // ---------- DTO ----------

  async toMessageDtos(rows: MessageRow[]): Promise<MessageDto[]> {
    const senders = new Map((await this.users.findByIds([...new Set(rows.map((r) => r.senderId))])).map((u) => [u.id, u.name]));
    return rows.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      clientId: m.clientId,
      sender: { id: m.senderId, name: senders.get(m.senderId) ?? '' },
      body: m.body,
      replyToId: m.replyToId,
      attachments: [...m.attachments]
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
        .map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size })),
      createdAt: m.createdAt.toISOString(),
      pinnedAt: m.pinnedAt?.toISOString() ?? null,
    }));
  }

  /** Tin theo danh sách id, giữ đúng thứ tự ids; bỏ tin không tồn tại. */
  async getMessagesByIds(ids: string[]): Promise<MessageDto[]> {
    const rows = await this.prisma.message.findMany({ where: { id: { in: ids } }, include: { attachments: true } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return this.toMessageDtos(ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])));
  }

  // ---------- gửi và đọc tin ----------

  async sendMessage(senderId: string, input: SendMessageInput): Promise<MessageDto> {
    const parsed = sendSchema.safeParse(input);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    const { conversationId, clientId, replyToId } = parsed.data;
    const body = parsed.data.body.normalize('NFC').trim();
    const attachmentIds = [...new Set(parsed.data.attachmentIds ?? [])];
    if (!body && attachmentIds.length === 0) throw new AppError(422, 'VALIDATION', 'Tin nhắn không được để trống.');

    await this.assertCanPost(senderId, conversationId);

    const existing = await this.findByClientId(senderId, clientId);
    if (existing) return this.replayOf(existing, conversationId);

    if (replyToId && !(await this.prisma.message.findFirst({ where: { id: replyToId, conversationId }, select: { id: true } }))) {
      throw new AppError(422, 'VALIDATION', 'Tin được trả lời không thuộc hội thoại này.');
    }
    await this.assertAttachmentsUsable(senderId, attachmentIds);

    let row: MessageRow;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: { conversationId, senderId, clientId, body, replyToId: replyToId ?? null },
        });
        if (attachmentIds.length > 0) {
          const claimed = await tx.attachment.updateMany({
            where: { id: { in: attachmentIds }, uploaderId: senderId, messageId: null },
            data: { messageId: created.id },
          });
          if (claimed.count !== attachmentIds.length) {
            throw new AppError(422, 'VALIDATION', 'Tệp đính kèm đã được dùng cho tin nhắn khác.');
          }
        }
        await tx.conversationMember.updateMany({ where: { conversationId, userId: senderId }, data: { lastReadMessageId: created.id } });
        return tx.message.findUniqueOrThrow({ where: { id: created.id }, include: { attachments: true } });
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        // Gửi lại song song cùng (senderId, clientId): trả tin đã có, không phát sự kiện lần hai.
        const again = await this.findByClientId(senderId, clientId);
        if (again) return this.replayOf(again, conversationId);
      }
      throw e;
    }
    const [message] = await this.toMessageDtos([row]);
    this.events.emit(CHAT_EVENTS.messageCreated, { message } satisfies ChatMessageCreatedEvent);
    return message;
  }

  /** Gửi lại cùng (senderId, clientId): trả tin cũ, trừ khi mã đó đã dùng ở hội thoại khác. */
  private replayOf(existing: MessageDto, conversationId: string): MessageDto {
    if (existing.conversationId !== conversationId) {
      throw new AppError(409, 'CLIENT_ID_CONFLICT', 'Mã tin nhắn đã được dùng ở hội thoại khác');
    }
    return existing;
  }

  private async findByClientId(senderId: string, clientId: string): Promise<MessageDto | null> {
    const row = await this.prisma.message.findUnique({
      where: { senderId_clientId: { senderId, clientId } },
      include: { attachments: true },
    });
    return row ? (await this.toMessageDtos([row]))[0] : null;
  }

  private async assertAttachmentsUsable(senderId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const rows = await this.prisma.attachment.findMany({ where: { id: { in: ids } } });
    if (rows.length !== ids.length || rows.some((a) => a.uploaderId !== senderId)) {
      throw new AppError(403, 'FORBIDDEN', 'Tệp đính kèm không phải của bạn.');
    }
    if (rows.some((a) => a.messageId)) throw new AppError(422, 'VALIDATION', 'Tệp đính kèm đã được dùng cho tin nhắn khác.');
  }

  /**
   * Không có `after`: mới nhất trước, `cursor` = id tin cũ nhất của trang trước.
   * Có `after`: lấy lại tin bị lỡ. Trả các tin có createdAt >= createdAt(tin mốc) - SYNC_OVERLAP_MS (5 giây), trừ chính tin mốc,
   * tăng dần theo (createdAt, id). CÓ THỂ gồm tin client đã có (client khử trùng theo id): khoảng gối bù cho tin có createdAt
   * sớm hơn nhưng commit muộn hơn tin mốc. `nextCursor` = id tin cuối, dùng làm `after` tiếp
   * (nếu quá `limit` tin nằm trong một khoảng 5 giây thì trang sau có thể lặp lại; vẫn an toàn vì khử trùng).
   */
  async listMessages(userId: string, conversationId: string, opts: ListMessagesOptions = {}): Promise<Page<MessageDto>> {
    await this.assertMember(userId, conversationId);
    const limit = clampLimit(opts.limit);
    const base = { conversationId, hiddenAt: null };
    const anchorId = opts.after ?? opts.cursor;
    const anchor = anchorId ? await this.prisma.message.findFirst({ where: { id: anchorId, conversationId } }) : null;
    if (anchorId && !anchor) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn mốc.');

    const forward = Boolean(opts.after);
    const rows = await this.prisma.message.findMany({
      where: {
        ...base,
        ...(anchor
          ? forward
            ? { createdAt: { gte: new Date(anchor.createdAt.getTime() - SYNC_OVERLAP_MS) }, id: { not: anchor.id } }
            : beforeAnchor(anchor)
          : {}),
      },
      orderBy: forward ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { attachments: true },
    });
    const page = paginate(rows, limit, (m) => m.id);
    return { items: await this.toMessageDtos(page.items), nextCursor: page.nextCursor };
  }

  /** Đánh dấu đã đọc đến messageId (chỉ tiến, không lùi). */
  async markRead(userId: string, conversationId: string, messageId: string): Promise<void> {
    await this.assertMember(userId, conversationId);
    const target = await this.prisma.message.findFirst({ where: { id: messageId, conversationId } });
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    const member = await this.prisma.conversationMember.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId, userId } },
    });
    const current = member.lastReadMessageId ? await this.prisma.message.findUnique({ where: { id: member.lastReadMessageId } }) : null;
    if (current && (current.createdAt > target.createdAt || (current.createdAt.getTime() === target.createdAt.getTime() && current.id >= target.id))) return;
    await this.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { lastReadMessageId: target.id },
    });
  }

  // ---------- hội thoại ----------

  async openDirect(fromId: string, toId: string, opts: { bypassPolicy?: boolean } = {}): Promise<ConversationDto> {
    if (fromId === toId) throw new AppError(422, 'VALIDATION', 'Bạn không thể nhắn tin cho chính mình.');
    const to = await this.users.findById(toId);
    if (!to || to.status !== 'ACTIVE') throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng này.');
    if (!opts.bypassPolicy && !(await this.users.canMessage(fromId, toId))) {
      throw new AppError(403, 'FORBIDDEN', 'Người này không nhận tin nhắn từ bạn.');
    }
    const lockKey = `direct:${[fromId, toId].sort().join(':')}`;
    const conv = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const found = await tx.conversation.findFirst({
        where: { type: 'DIRECT', AND: [{ members: { some: { userId: fromId } } }, { members: { some: { userId: toId } } }] },
      });
      if (!found) {
        return tx.conversation.create({
          data: { type: 'DIRECT', members: { create: [{ userId: fromId }, { userId: toId }] } },
        });
      }
      await tx.conversationMember.updateMany({ where: { conversationId: found.id, userId: fromId }, data: { leftAt: null } });
      return found;
    });
    return (await this.toConversationDtos(fromId, [conv]))[0];
  }

  async listConversations(userId: string, opts: PageOptions = {}): Promise<Page<ConversationDto>> {
    const limit = clampLimit(opts.limit);
    const memberships = await this.prisma.conversationMember.findMany({
      where: { userId, leftAt: null },
      include: { conversation: true },
    });
    const dtos = await this.toConversationDtos(
      userId,
      memberships.map((m) => m.conversation),
    );
    dtos.sort((a, b) => {
      const ta = a.lastMessage?.createdAt ?? a.createdAt;
      const tb = b.lastMessage?.createdAt ?? b.createdAt;
      return ta < tb ? 1 : ta > tb ? -1 : a.id < b.id ? 1 : -1;
    });
    const start = opts.cursor ? dtos.findIndex((c) => c.id === opts.cursor) + 1 : 0;
    return paginate(dtos.slice(start, start + limit + 1), limit, (c) => c.id);
  }

  private async toConversationDtos(userId: string, convs: Conversation[]): Promise<ConversationDto[]> {
    const directIds = convs.filter((c) => c.type === 'DIRECT').map((c) => c.id);
    const peerRows = await this.prisma.conversationMember.findMany({
      where: { conversationId: { in: directIds }, userId: { not: userId } },
    });
    const peers = new Map((await this.users.findByIds(peerRows.map((p) => p.userId))).map((u) => [u.id, u]));
    const peerOf = new Map(peerRows.map((p) => [p.conversationId, peers.get(p.userId)]));
    const mine = new Map(
      (await this.prisma.conversationMember.findMany({ where: { userId, conversationId: { in: convs.map((c) => c.id) } } })).map((m) => [
        m.conversationId,
        m,
      ]),
    );

    return Promise.all(
      convs.map(async (c) => {
        const last = await this.prisma.message.findFirst({
          where: { conversationId: c.id, hiddenAt: null },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: { attachments: true },
        });
        const readId = mine.get(c.id)?.lastReadMessageId;
        const readAnchor = readId ? await this.prisma.message.findUnique({ where: { id: readId } }) : null;
        const unreadCount = await this.prisma.message.count({
          where: { conversationId: c.id, hiddenAt: null, senderId: { not: userId }, ...(readAnchor ? afterAnchor(readAnchor) : {}) },
        });
        const peerUser = peerOf.get(c.id);
        return {
          id: c.id,
          type: c.type,
          sectionId: c.sectionId,
          title: c.type === 'DIRECT' ? (peerUser?.name ?? '') : (c.title ?? ''),
          peer: c.type === 'DIRECT' && peerUser ? { id: peerUser.id, name: peerUser.name } : null,
          lastMessage: last ? (await this.toMessageDtos([last]))[0] : null,
          unreadCount,
          createdAt: c.createdAt.toISOString(),
        };
      }),
    );
  }
}
