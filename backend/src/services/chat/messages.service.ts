import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type ChatMessageCreatedEvent, type MessageDto, type Page, CHAT_EVENTS, SYNC_OVERLAP_MS } from '@utt/shared';
import { isUniqueViolation, PrismaService } from '../../config/prisma.service';
import {
  type MessageRow,
  type SendMessageInput,
  sendMessageSchema,
  UNUSED_ATTACHMENT,
  WITH_ATTACHMENTS,
} from '../../models/chat.model';
import { avatarUrlOf } from '../../models/user.model';
import { pickInOrder, unique } from '../../utils/collections';
import { AppError, forbidden, invalid, notFound } from '../../utils/errors';
import {
  type Anchor,
  type PageOptions,
  clampLimit,
  newerThan,
  NEWEST_FIRST,
  olderThan,
  OLDEST_FIRST,
  paginate,
} from '../../utils/pagination';
import { assertClean } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { ChatAccessService } from './chat-access.service';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;
const OVERLAP_PREFIX_MAX = 200;

/** Con trỏ của `after=`: base64url("s:<createdAt ISO>|<id>"). Id tin là uuid nên không bao giờ giống dạng này. */
const encodeContinuation = (m: Anchor) => Buffer.from(`s:${m.createdAt.toISOString()}|${m.id}`).toString('base64url');
function decodeContinuation(raw: string): Anchor | null {
  const match = /^s:(.+)\|(.+)$/.exec(Buffer.from(raw, 'base64url').toString('utf8'));
  if (!match) return null;
  const createdAt = new Date(match[1]);
  return Number.isNaN(createdAt.getTime()) ? null : { createdAt, id: match[2] };
}

/** Gửi và đọc tin nhắn. */
@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ChatAccessService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
  ) {}

  // ---------- gửi ----------

  /** Gửi lại cùng `clientId` thì trả tin đã có, không tạo tin thứ hai. */
  async sendMessage(senderId: string, input: SendMessageInput, { forwarded = false } = {}): Promise<MessageDto> {
    const data = parseInput(sendMessageSchema, input);
    const { conversationId, clientId, replyToId } = data;
    const body = data.body.normalize('NFC').trim();
    const attachmentIds = unique(data.attachmentIds ?? []);
    if (!body && attachmentIds.length === 0) throw invalid('Tin nhắn không được để trống.');
    assertClean(body);

    await this.access.assertCanPost(senderId, conversationId);
    await this.safety.assertNotRestricted(senderId, 'CHAT');

    const existing = await this.findSent(senderId, clientId, conversationId);
    if (existing) return existing;

    if (replyToId && !(await this.prisma.message.count({ where: { id: replyToId, conversationId } }))) {
      throw invalid('Tin được trả lời không thuộc hội thoại này.');
    }
    await this.assertAttachmentsUsable(senderId, attachmentIds);

    let row: MessageRow;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const { id } = await tx.message.create({
          data: { conversationId, senderId, clientId, body, replyToId: replyToId ?? null, forwarded },
        });
        if (attachmentIds.length > 0) {
          const claimed = await tx.attachment.updateMany({
            where: { id: { in: attachmentIds }, uploaderId: senderId, ...UNUSED_ATTACHMENT },
            data: { messageId: id },
          });
          if (claimed.count !== attachmentIds.length) throw invalid('Tệp đính kèm đã được dùng cho tin nhắn khác.');
        }
        await tx.conversationMember.updateMany({
          where: { conversationId, userId: senderId },
          data: { lastReadMessageId: id },
        });
        return tx.message.findUniqueOrThrow({ where: { id }, include: WITH_ATTACHMENTS });
      });
    } catch (e) {
      // Hai yêu cầu song song cùng (senderId, clientId): trả tin đã có, không phát sự kiện lần hai.
      const sent = isUniqueViolation(e) ? await this.findSent(senderId, clientId, conversationId) : null;
      if (sent) return sent;
      throw e;
    }
    const [message] = await this.toMessageDtos([row]);
    this.events.emit(CHAT_EVENTS.messageCreated, { message } satisfies ChatMessageCreatedEvent);
    return message;
  }

  /** Tin đã gửi với `clientId` này; mã đã dùng ở hội thoại khác thì 409. */
  private async findSent(senderId: string, clientId: string, conversationId: string): Promise<MessageDto | null> {
    const row = await this.prisma.message.findUnique({
      where: { senderId_clientId: { senderId, clientId } },
      include: WITH_ATTACHMENTS,
    });
    if (!row) return null;
    if (row.conversationId !== conversationId)
      throw new AppError(409, 'CLIENT_ID_CONFLICT', 'Mã tin nhắn đã được dùng ở hội thoại khác');
    return (await this.toMessageDtos([row]))[0];
  }

  private async assertAttachmentsUsable(senderId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const rows = await this.prisma.attachment.findMany({ where: { id: { in: ids } } });
    if (rows.length !== ids.length || rows.some((a) => a.uploaderId !== senderId))
      throw forbidden('Tệp đính kèm không phải của bạn.');
    if (rows.some((a) => a.messageId)) throw invalid('Tệp đính kèm đã được dùng cho tin nhắn khác.');
  }

  // ---------- đọc ----------

  /** Mới nhất trước; `cursor` = id tin cũ nhất của trang trước. Có `after` thì lấy các tin đến sau (xem listAfter). */
  async listMessages(
    userId: string,
    conversationId: string,
    opts: PageOptions & { after?: string } = {},
  ): Promise<Page<MessageDto>> {
    await this.access.assertCanRead(userId, conversationId);
    const limit = clampLimit(opts.limit, DEFAULT_LIMIT, MAX_LIMIT);
    if (opts.after) return this.listAfter(conversationId, opts.after, limit);

    const anchor = opts.cursor ? await this.requireAnchor(conversationId, opts.cursor) : null;
    const rows = await this.prisma.message.findMany({
      where: { conversationId, hiddenAt: null, ...(anchor ? olderThan(anchor) : {}) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: WITH_ATTACHMENTS,
    });
    const page = paginate(rows, limit, (m) => m.id);
    return { items: await this.toMessageDtos(page.items), nextCursor: page.nextCursor };
  }

  /**
   * Lấy lại tin bị lỡ, cũ đến mới. `after` là một trong hai:
   * - Id tin mốc của client: trả thêm phần gối ở đầu, gồm tối đa 200 tin trong khoảng SYNC_OVERLAP_MS trước mốc và không
   *   tính vào `limit`. Phần này bù cho tin có createdAt sớm hơn nhưng ghi xong muộn hơn mốc; client tự bỏ tin trùng.
   * - `nextCursor` của lần gọi trước: đi tiếp từ vị trí đó, không có gối.
   * Client lặp với `after=nextCursor` tới khi nhận null.
   */
  private async listAfter(conversationId: string, after: string, limit: number): Promise<Page<MessageDto>> {
    const continuation = decodeContinuation(after);
    const anchor = continuation ?? (await this.requireAnchor(conversationId, after));
    const overlap = continuation ? [] : await this.listOverlap(conversationId, anchor);
    const rows = await this.prisma.message.findMany({
      where: { conversationId, hiddenAt: null, ...newerThan(anchor) },
      orderBy: OLDEST_FIRST,
      take: limit + 1,
      include: WITH_ATTACHMENTS,
    });
    const page = paginate(rows, limit, encodeContinuation);
    return { items: await this.toMessageDtos([...overlap, ...page.items]), nextCursor: page.nextCursor };
  }

  private async listOverlap(conversationId: string, { createdAt, id }: Anchor): Promise<MessageRow[]> {
    const from = new Date(createdAt.getTime() - SYNC_OVERLAP_MS);
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        hiddenAt: null,
        OR: [{ createdAt: { gte: from, lt: createdAt } }, { createdAt, id: { lt: id } }],
      },
      orderBy: NEWEST_FIRST,
      take: OVERLAP_PREFIX_MAX,
      include: WITH_ATTACHMENTS,
    });
    return rows.reverse();
  }

  private async requireAnchor(conversationId: string, messageId: string): Promise<Anchor> {
    const anchor = await this.prisma.message.findFirst({ where: { id: messageId, conversationId } });
    if (!anchor) throw notFound('Không tìm thấy tin nhắn mốc.');
    return anchor;
  }

  /** Tin theo danh sách id, giữ đúng thứ tự; bỏ tin không tồn tại. */
  async getMessagesByIds(ids: string[]): Promise<MessageDto[]> {
    const rows = await this.prisma.message.findMany({ where: { id: { in: ids } }, include: WITH_ATTACHMENTS });
    return this.toMessageDtos(pickInOrder(ids, rows));
  }

  /** Tin còn hiển thị kèm lớp của hội thoại chứa nó; null nếu không có. Không kiểm quyền. */
  getVisibleMessage(messageId: string) {
    return this.prisma.message.findFirst({
      where: { id: messageId, hiddenAt: null },
      include: { conversation: { select: { sectionId: true } } },
    });
  }

  /** Tin bị báo cáo cùng `before` tin liền trước nó, cũ đến mới. Không kiểm quyền. */
  async getMessageContext(messageId: string, before = 5): Promise<{ message: MessageDto; before: MessageDto[] }> {
    const target = await this.prisma.message.findUnique({ where: { id: messageId }, include: WITH_ATTACHMENTS });
    if (!target) throw notFound('Không tìm thấy tin nhắn.');
    const previous = await this.prisma.message.findMany({
      where: { conversationId: target.conversationId, hiddenAt: null, ...olderThan(target) },
      orderBy: NEWEST_FIRST,
      take: before,
      include: WITH_ATTACHMENTS,
    });
    const [message, ...rest] = await this.toMessageDtos([target, ...previous.reverse()]);
    return { message, before: rest };
  }

  async toMessageDtos(rows: MessageRow[]): Promise<MessageDto[]> {
    const senders = await this.users.mapByIds(rows.map((r) => r.senderId));
    const polls = await this.prisma.poll.findMany({
      where: { messageId: { in: rows.map((r) => r.id) } },
      select: { id: true, messageId: true },
    });
    const pollIdOf = new Map(polls.map((p) => [p.messageId, p.id]));
    return rows.map((m) => {
      const sender = senders.get(m.senderId);
      const pollId = pollIdOf.get(m.id);
      return {
        id: m.id,
        conversationId: m.conversationId,
        clientId: m.clientId,
        sender: { id: m.senderId, name: sender?.name ?? '', avatarUrl: sender ? avatarUrlOf(sender) : null },
        body: m.body,
        replyToId: m.replyToId,
        attachments: [...m.attachments]
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
          .map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size })),
        createdAt: m.createdAt.toISOString(),
        pinnedAt: m.pinnedAt?.toISOString() ?? null,
        editedAt: m.editedAt?.toISOString() ?? null,
        ...(m.forwarded ? { forwarded: true as const } : {}),
        ...(pollId ? { pollId } : {}),
      };
    });
  }
}
