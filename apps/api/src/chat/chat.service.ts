import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  FORWARD_TARGETS_MAX,
  CHAT_EVENTS,
  SYNC_OVERLAP_MS,
  compareVnName,
  type ReadersDto,
  type ChatMemberAddedEvent,
  type ChatMessageCreatedEvent,
  type MessageHiddenEvent,
  type MessageUpdatedPayload,
  type ConversationDto,
  type MessageDto,
  type Page,
} from '@utt/shared';
import { z } from 'zod';
import { ClassesService } from '../classes/classes.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { assertClean } from '../common/text';
import { paginate } from '../common/pagination';
import { isUniqueViolation, PrismaService } from '../common/prisma.service';
import { parseInput } from '../common/validation';
import { SafetyService } from '../moderation/safety.service';
import type { Attachment, Conversation, Message } from '../generated/prisma/client';
import { UsersService, avatarUrlOf } from '../users/users.service';

const MESSAGE_INVALID = 'Tin nhắn không hợp lệ.';
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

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
interface ListMessagesOptions extends PageOptions {
  after?: string;
}

type MessageRow = Message & { attachments: Attachment[] };
type Anchor = { createdAt: Date; id: string };

export const clampLimit = (n: number | undefined) => Math.min(MAX_LIMIT, Math.max(1, Math.floor(n ?? DEFAULT_LIMIT)));
const OVERLAP_PREFIX_MAX = 200;
/** Cursor mờ của after=: base64url("s:<createdAt ISO>|<id>"). Id tin là uuid nên không bao giờ giống dạng này. */
const encodeContinuation = (m: Anchor) => Buffer.from(`s:${m.createdAt.toISOString()}|${m.id}`).toString('base64url');
function decodeContinuation(raw: string): Anchor | null {
  const match = /^s:(.+)\|(.+)$/.exec(Buffer.from(raw, 'base64url').toString('utf8'));
  const createdAt = match ? new Date(match[1]) : null;
  return match && createdAt && !Number.isNaN(createdAt.getTime()) ? { createdAt, id: match[2] } : null;
}
/** Tin nằm sau anchor theo (createdAt, id). */
const afterAnchor = (a: Anchor) => ({ OR: [{ createdAt: { gt: a.createdAt } }, { createdAt: a.createdAt, id: { gt: a.id } }] });
const beforeAnchor = (a: Anchor) => ({ OR: [{ createdAt: { lt: a.createdAt } }, { createdAt: a.createdAt, id: { lt: a.id } }] });

/** Thu hồi tin nhắn được trong 24 giờ sau khi gửi. */
export const RECALL_WINDOW_MS = 24 * 3_600_000;

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Thành viên hiện tại (chưa leftAt) mới được đọc và gửi. Không phải thành viên (hoặc hội thoại không có) → 403. */
  async assertMember(userId: string, conversationId: string): Promise<void> {
    const m = await this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
    if (!m || m.leftAt) throw new AppError(403, 'FORBIDDEN', 'Bạn không còn trong hội thoại này.');
  }

  /** Id các hội thoại người dùng còn là thành viên (leftAt IS NULL), để gateway cho vào phòng khi nối. */
  async listActiveConversationIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.conversationMember.findMany({ where: { userId, leftAt: null }, select: { conversationId: true } });
    return rows.map((r) => r.conversationId);
  }

  /**
   * Đọc tin: thành viên hiện tại; riêng lớp ARCHIVED còn cho thành viên cũ nếu họ còn trong hội thoại lúc lưu trữ
   * (leftAt rỗng hoặc leftAt >= archivedAt). Người chưa từng là thành viên → 403.
   */
  async assertCanRead(userId: string, conversationId: string): Promise<void> {
    const m = await this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
    if (m && !m.leftAt) return;
    if (m?.leftAt) {
      const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { sectionId: true } });
      if (conv?.sectionId) {
        const section = await this.classes.getSectionBrief(conv.sectionId);
        if (section.status === 'ARCHIVED' && section.archivedAt && m.leftAt >= section.archivedAt) return;
      }
    }
    throw new AppError(403, 'FORBIDDEN', 'Bạn không còn trong hội thoại này.');
  }

  /**
   * Gửi tin: phải là thành viên hiện tại. Kênh ANNOUNCEMENT chỉ giảng viên của lớp đăng (403).
   * Lớp ARCHIVED chỉ đọc (409); CLOSING vẫn gửi được. Hội thoại DIRECT: hai bên đã chặn nhau thì 403
   * (chặn không ảnh hưởng nhóm lớp chung). Kiểm tra bị hạn chế nằm ở sendMessage.
   */
  async assertCanPost(userId: string, conversationId: string): Promise<void> {
    await this.assertMember(userId, conversationId);
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { type: true, sectionId: true } });
    if (conv?.type === 'DIRECT') {
      for (const peerId of (await this.listActiveMemberIds(conversationId)).filter((id) => id !== userId)) {
        if (await this.safety.isBlocked(userId, peerId)) {
          throw new AppError(403, 'FORBIDDEN', 'Bạn không thể nhắn tin cho người này.');
        }
      }
    }
    if (!conv?.sectionId) return;
    const section = await this.classes.getSectionBrief(conv.sectionId);
    if (conv.type === 'ANNOUNCEMENT' && section.lecturerId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của lớp mới đăng được thông báo.');
    }
    if (section.status === 'ARCHIVED') throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, chỉ đọc.');
  }

  async getConversationInfo(conversationId: string) {
    return this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, type: true, sectionId: true, title: true } });
  }

  private async isActiveMember(userId: string, conversationId: string): Promise<boolean> {
    const m = await this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } }, select: { leftAt: true } });
    return !!m && !m.leftAt;
  }

  /** Id thành viên hiện tại (leftAt rỗng) của hội thoại. */
  async listActiveMemberIds(conversationId: string): Promise<string[]> {
    const rows = await this.prisma.conversationMember.findMany({ where: { conversationId, leftAt: null }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  /**
   * Ai đã đọc tin `messageId`. Xem được: người gửi tin (mọi hội thoại), hoặc giảng viên của lớp sở hữu hội thoại (403 nếu không).
   * "Đã đọc" = lastReadMessageId của thành viên trỏ tới tin ở hoặc sau messageId theo (createdAt, id).
   * Bỏ giảng viên và người gửi tin khỏi hai danh sách.
   */
  async listReaders(userId: string, conversationId: string, messageId: string): Promise<ReadersDto> {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { sectionId: true } });
    if (!conv) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy hội thoại.');
    const target = await this.prisma.message.findFirst({ where: { id: messageId, conversationId, hiddenAt: null } });
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    const allowed = target.senderId === userId ? await this.isActiveMember(userId, conversationId) : !!conv.sectionId && (await this.classes.isSectionLecturer(userId, conv.sectionId));
    if (!allowed) throw new AppError(403, 'FORBIDDEN', 'Chỉ người gửi hoặc giảng viên của lớp mới xem được ai đã đọc tin này.');
    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null, userId: { notIn: [userId, target.senderId] } },
    });
    const lastIds = members.flatMap((m) => (m.lastReadMessageId ? [m.lastReadMessageId] : []));
    const lastRead = new Map((await this.prisma.message.findMany({ where: { id: { in: lastIds } } })).map((m) => [m.id, m]));
    const users = new Map((await this.users.findByIds(members.map((m) => m.userId))).map((u) => [u.id, u]));
    const out: ReadersDto = { read: [], unread: [] };
    for (const m of members) {
      const u = users.get(m.userId);
      if (!u) continue;
      const lr = m.lastReadMessageId ? lastRead.get(m.lastReadMessageId) : undefined;
      const hasRead = !!lr && (lr.createdAt > target.createdAt || (lr.createdAt.getTime() === target.createdAt.getTime() && lr.id >= target.id));
      (hasRead ? out.read : out.unread).push({ id: u.id, name: u.name, studentCode: u.studentCode });
    }
    out.read.sort((a, b) => compareVnName(a.name, b.name));
    out.unread.sort((a, b) => compareVnName(a.name, b.name));
    return out;
  }

  // ---------- DTO ----------

  async toMessageDtos(rows: MessageRow[]): Promise<MessageDto[]> {
    const senders = new Map((await this.users.findByIds([...new Set(rows.map((r) => r.senderId))])).map((u) => [u.id, u]));
    const pollOf = new Map(
      (await this.prisma.poll.findMany({ where: { messageId: { in: rows.map((r) => r.id) } }, select: { id: true, messageId: true } })).map((p) => [p.messageId, p.id]),
    );
    return rows.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      clientId: m.clientId,
      sender: { id: m.senderId, name: senders.get(m.senderId)?.name ?? '', avatarUrl: avatarUrlOf(senders.get(m.senderId) ?? { avatarId: null }) },
      body: m.body,
      replyToId: m.replyToId,
      attachments: [...m.attachments]
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
        .map((a) => ({ id: a.id, name: a.name, mime: a.mime, size: a.size })),
      createdAt: m.createdAt.toISOString(),
      pinnedAt: m.pinnedAt?.toISOString() ?? null,
      editedAt: m.editedAt?.toISOString() ?? null,
      ...(m.forwarded ? { forwarded: true as const } : {}),
      ...(pollOf.has(m.id) ? { pollId: pollOf.get(m.id) } : {}),
    }));
  }

  /** Tin theo danh sách id, giữ đúng thứ tự ids; bỏ tin không tồn tại. */
  async getMessagesByIds(ids: string[]): Promise<MessageDto[]> {
    const rows = await this.prisma.message.findMany({ where: { id: { in: ids } }, include: { attachments: true } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return this.toMessageDtos(ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])));
  }

  // ---------- gửi và đọc tin ----------

  async sendMessage(senderId: string, input: SendMessageInput, opts: { forwarded?: boolean } = {}): Promise<MessageDto> {
    const data = parseInput(sendSchema, input);
    const { conversationId, clientId, replyToId } = data;
    const body = data.body.normalize('NFC').trim();
    const attachmentIds = [...new Set(data.attachmentIds ?? [])];
    if (!body && attachmentIds.length === 0) throw new AppError(422, 'VALIDATION', 'Tin nhắn không được để trống.');
    assertClean(body);

    await this.assertCanPost(senderId, conversationId);
    await this.safety.assertNotRestricted(senderId, 'CHAT');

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
          data: { conversationId, senderId, clientId, body, replyToId: replyToId ?? null, forwarded: !!opts.forwarded },
        });
        if (attachmentIds.length > 0) {
          const claimed = await tx.attachment.updateMany({
            where: { id: { in: attachmentIds }, uploaderId: senderId, messageId: null, postId: null, listingId: null, profileUserId: null },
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
   *
   * Có `after` (lấy lại tin bị lỡ), items luôn tăng dần theo (createdAt, id), hai chế độ:
   * - `after=<id tin>` (mốc của client): items = TIỀN TỐ GỐI rồi tới các tin MỚI.
   *   Tiền tố gồm tối đa 200 tin có createdAt trong [mốc - SYNC_OVERLAP_MS, mốc], trừ chính tin mốc, KHÔNG tính vào `limit`;
   *   chúng có thể đã có ở client (khử trùng theo id), bù cho tin createdAt sớm hơn nhưng commit muộn hơn mốc.
   *   Sau đó tối đa `limit` tin nằm sau mốc theo (createdAt, id).
   * - `after=<nextCursor>` (chuỗi mờ do server trả): chỉ gồm tối đa `limit` tin nằm sau vị trí đó, KHÔNG có gối.
   * `nextCursor` luôn là chuỗi mờ trỏ tới tin mới nhất trong phần MỚI; null nếu không còn tin nào nằm sau phần đã trả.
   * Client lặp `after=nextCursor` tới khi null, nên mỗi trang tiến thêm đúng `limit` tin.
   */
  async listMessages(userId: string, conversationId: string, opts: ListMessagesOptions = {}): Promise<Page<MessageDto>> {
    await this.assertCanRead(userId, conversationId);
    const limit = clampLimit(opts.limit);
    const base = { conversationId, hiddenAt: null };

    if (opts.after) {
      const continuation = decodeContinuation(opts.after);
      const anchor = continuation ?? (await this.prisma.message.findFirst({ where: { id: opts.after, conversationId } }));
      if (!anchor) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn mốc.');

      let prefix: MessageRow[] = [];
      if (!continuation) {
        const lo = new Date(anchor.createdAt.getTime() - SYNC_OVERLAP_MS);
        prefix = (
          await this.prisma.message.findMany({
            where: {
              ...base,
              OR: [{ createdAt: { gte: lo, lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }],
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: OVERLAP_PREFIX_MAX,
            include: { attachments: true },
          })
        ).reverse();
      }
      const newer = await this.prisma.message.findMany({
        where: { ...base, ...afterAnchor(anchor) },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        include: { attachments: true },
      });
      const items = newer.slice(0, limit);
      const nextCursor = newer.length > limit ? encodeContinuation(items[items.length - 1]) : null;
      return { items: await this.toMessageDtos([...prefix, ...items]), nextCursor };
    }

    const anchor = opts.cursor ? await this.prisma.message.findFirst({ where: { id: opts.cursor, conversationId } }) : null;
    if (opts.cursor && !anchor) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn mốc.');
    const rows = await this.prisma.message.findMany({
      where: { ...base, ...(anchor ? beforeAnchor(anchor) : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { attachments: true },
    });
    const page = paginate(rows, limit, (m) => m.id);
    return { items: await this.toMessageDtos(page.items), nextCursor: page.nextCursor };
  }

  // ---------- ghim tin (Việc 9) ----------

  /**
   * Ghim hoặc bỏ ghim một tin. Chỉ giảng viên hoặc lớp trưởng của lớp sở hữu hội thoại (SECTION, ANNOUNCEMENT, ASSIGNMENT)
   * và phải còn trong hội thoại; lớp ARCHIVED → 409; tin đã ẩn → 404. Phát `message:updated {id, conversationId, pinnedAt}`.
   */
  async pinMessage(actorId: string, messageId: string, pinned: boolean): Promise<void> {
    const m = await this.prisma.message.findFirst({ where: { id: messageId, hiddenAt: null }, select: { id: true, conversationId: true } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    const conv = await this.prisma.conversation.findUniqueOrThrow({ where: { id: m.conversationId }, select: { sectionId: true } });
    const allowed =
      !!conv.sectionId && ((await this.classes.isSectionLecturer(actorId, conv.sectionId)) || (await this.classes.isSectionLeader(actorId, conv.sectionId)));
    if (!allowed) throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên hoặc lớp trưởng của lớp mới ghim được tin nhắn.');
    await this.assertMember(actorId, m.conversationId);
    if ((await this.classes.getSectionBrief(conv.sectionId!)).status === 'ARCHIVED') throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, chỉ đọc.');
    const pinnedAt = pinned ? this.clock.now() : null;
    await this.prisma.message.update({ where: { id: m.id }, data: { pinnedAt } });
    this.events.emit(CHAT_EVENTS.messageUpdated, {
      id: m.id,
      conversationId: m.conversationId,
      pinnedAt: pinnedAt?.toISOString() ?? null,
    } satisfies MessageUpdatedPayload);
  }

  /** Các tin đang ghim của hội thoại (mới ghim trước, tối đa 20), không có tin đã ẩn. */
  async listPinned(userId: string, conversationId: string): Promise<Page<MessageDto>> {
    await this.assertCanRead(userId, conversationId);
    const rows = await this.prisma.message.findMany({
      where: { conversationId, hiddenAt: null, pinnedAt: { not: null } },
      orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
      take: 20,
      include: { attachments: true },
    });
    return { items: await this.toMessageDtos(rows), nextCursor: null };
  }

  // ---------- kiểm duyệt (Việc 8) ----------

  /** Thông tin tối thiểu của một tin để hàng đợi báo cáo hiển thị; không kiểm quyền. */
  async getMessageBrief(messageId: string) {
    const m = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true, body: true, senderId: true, hiddenAt: true, _count: { select: { attachments: true } } },
    });
    if (!m) return null;
    const sender = await this.users.findById(m.senderId);
    return {
      id: m.id,
      conversationId: m.conversationId,
      body: m.body,
      senderId: m.senderId,
      senderName: sender?.name ?? null,
      hidden: m.hiddenAt !== null,
      attachmentCount: m._count.attachments,
    };
  }

  /** Tin nhắn kèm hội thoại/lớp của nó và tệp đính kèm; null nếu không có. Không kiểm quyền; người gọi tự xử lý tin bị ẩn (`hidden`). */
  async getMessage(messageId: string) {
    const m = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        body: true,
        hiddenAt: true,
        conversation: { select: { type: true, sectionId: true } },
        attachments: { select: { id: true, name: true, mime: true, size: true } },
      },
    });
    if (!m) return null;
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      body: m.body,
      hidden: m.hiddenAt !== null,
      conversationType: m.conversation.type,
      sectionId: m.conversation.sectionId,
      attachments: m.attachments,
    };
  }

  /** true nếu người dùng đọc được hội thoại (cùng quy tắc assertCanRead). */
  async canReadConversation(userId: string, conversationId: string): Promise<boolean> {
    try {
      await this.assertCanRead(userId, conversationId);
      return true;
    } catch (e) {
      if (e instanceof AppError) return false;
      throw e;
    }
  }

  /** Ẩn một tin (kiểm duyệt). true nếu vừa ẩn; phát chat.message.hidden để gateway báo client ẩn tin. */
  async hideMessage(messageId: string): Promise<boolean> {
    const m = await this.prisma.message.findUnique({ where: { id: messageId }, select: { conversationId: true } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    const r = await this.prisma.message.updateMany({ where: { id: messageId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (r.count === 0) return false;
    this.events.emit(CHAT_EVENTS.messageHidden, { conversationId: m.conversationId, messageId } satisfies MessageHiddenEvent);
    return true;
  }

  /** Kiểm duyệt viên bỏ ẩn tin nhắn (sửa khi ẩn nhầm); thành viên thấy lại ở lần tải hội thoại kế tiếp. Tin người gửi đã thu hồi thì giữ nguyên. */
  async unhideMessage(messageId: string): Promise<void> {
    await this.prisma.message.updateMany({ where: { id: messageId, recalledAt: null }, data: { hiddenAt: null } });
  }

  /**
   * Chuyển tiếp một tin mình đọc được sang tối đa FORWARD_TARGETS_MAX hội thoại mình gửi được.
   * Tệp đính kèm được chép thành bản ghi mới (dùng chung nội dung trong kho), nên quyền tải theo hội thoại đích.
   */
  async forwardMessage(userId: string, messageId: string, conversationIds: unknown): Promise<MessageDto[]> {
    const targets = parseInput(
      z
        .array(z.string({ error: MESSAGE_INVALID }).min(1, MESSAGE_INVALID), { error: 'Chọn hội thoại để chuyển tiếp.' })
        .min(1, 'Chọn ít nhất một hội thoại để chuyển tiếp.')
        .max(FORWARD_TARGETS_MAX, `Mỗi lần chuyển tiếp tối đa ${FORWARD_TARGETS_MAX} hội thoại.`),
      conversationIds,
    );
    const m = await this.prisma.message.findFirst({ where: { id: messageId, hiddenAt: null }, include: { attachments: true } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    await this.assertCanRead(userId, m.conversationId);
    if (await this.prisma.poll.count({ where: { messageId } })) throw new AppError(422, 'VALIDATION', 'Không chuyển tiếp được tin bình chọn.');
    const unique = [...new Set(targets)];
    // Kiểm tra hết trước khi gửi, để không gửi dở dang.
    for (const id of unique) await this.assertCanPost(userId, id);
    const out: MessageDto[] = [];
    for (const conversationId of unique) {
      const copies = await Promise.all(
        m.attachments.map((a) =>
          this.prisma.attachment.create({ data: { uploaderId: userId, storageKey: a.storageKey, name: a.name, mime: a.mime, size: a.size }, select: { id: true } }),
        ),
      );
      out.push(
        await this.sendMessage(userId, { conversationId, clientId: `fwd-${randomUUID()}`, body: m.body, attachmentIds: copies.map((c) => c.id) }, { forwarded: true }),
      );
    }
    return out;
  }

  /** Người gửi sửa nội dung tin của mình trong 24 giờ (như thu hồi); tin bình chọn không sửa được. */
  async editMessage(userId: string, messageId: string, body: unknown): Promise<MessageDto> {
    const m = await this.prisma.message.findFirst({ where: { id: messageId, hiddenAt: null }, include: { attachments: { select: { id: true } } } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    if (m.senderId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ sửa được tin nhắn của mình.');
    if (await this.prisma.poll.count({ where: { messageId } })) throw new AppError(422, 'VALIDATION', 'Không sửa được tin bình chọn.');
    if (Date.now() - m.createdAt.getTime() > RECALL_WINDOW_MS) throw new AppError(409, 'CONFLICT', 'Chỉ sửa được tin nhắn gửi trong vòng 24 giờ.');
    const text = parseInput(sendSchema.shape.body, body).normalize('NFC').trim();
    if (!text && m.attachments.length === 0) throw new AppError(422, 'VALIDATION', 'Tin nhắn không được để trống.');
    assertClean(text);
    await this.safety.assertNotRestricted(userId, 'CHAT');
    const editedAt = this.clock.now();
    const row = await this.prisma.message.update({ where: { id: messageId }, data: { body: text, editedAt }, include: { attachments: true } });
    this.events.emit(CHAT_EVENTS.messageUpdated, {
      id: m.id,
      conversationId: m.conversationId,
      body: text,
      editedAt: editedAt.toISOString(),
    } satisfies MessageUpdatedPayload);
    return (await this.toMessageDtos([row]))[0];
  }

  /** Người gửi thu hồi tin của mình trong 24 giờ: tin biến mất với mọi thành viên (phát `message:updated {hidden}`). */
  async recallMessage(userId: string, messageId: string): Promise<void> {
    const m = await this.prisma.message.findFirst({ where: { id: messageId, hiddenAt: null }, select: { senderId: true, createdAt: true } });
    if (!m) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    if (m.senderId !== userId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ thu hồi được tin nhắn của mình.');
    // Giờ gửi do cơ sở dữ liệu đặt theo đồng hồ thật, nên so với giờ thật.
    if (Date.now() - m.createdAt.getTime() > RECALL_WINDOW_MS) {
      throw new AppError(409, 'CONFLICT', 'Chỉ thu hồi được tin nhắn gửi trong vòng 24 giờ.');
    }
    const now = this.clock.now();
    await this.prisma.message.update({ where: { id: messageId }, data: { recalledAt: now } });
    await this.hideMessage(messageId);
  }

  /** Tin bị báo cáo cùng `before` tin liền trước nó (bỏ tin đã ẩn) theo (createdAt, id), cũ đến mới. Không kiểm tư cách thành viên. */
  async getMessageContext(messageId: string, before = 5): Promise<{ message: MessageDto; before: MessageDto[] }> {
    const target = await this.prisma.message.findUnique({ where: { id: messageId }, include: { attachments: true } });
    if (!target) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin nhắn.');
    const prev = await this.prisma.message.findMany({
      where: { conversationId: target.conversationId, hiddenAt: null, ...beforeAnchor(target) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: before,
      include: { attachments: true },
    });
    const [message, ...rest] = await this.toMessageDtos([target, ...prev.reverse()]);
    return { message, before: rest };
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
    if (await this.safety.isBlocked(fromId, toId)) throw new AppError(403, 'FORBIDDEN', 'Bạn không thể nhắn tin cho người này.');
    if (!opts.bypassPolicy && !(await this.users.canMessage(fromId, toId))) {
      throw new AppError(403, 'FORBIDDEN', 'Người này không nhận tin nhắn từ bạn.');
    }
    const lockKey = `direct:${[fromId, toId].sort().join(':')}`;
    const { conv, joined } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
      const found = await tx.conversation.findFirst({
        where: { type: 'DIRECT', AND: [{ members: { some: { userId: fromId } } }, { members: { some: { userId: toId } } }] },
      });
      if (!found) {
        const created = await tx.conversation.create({
          data: { type: 'DIRECT', members: { create: [{ userId: fromId }, { userId: toId }] } },
        });
        return { conv: created, joined: [fromId, toId] };
      }
      const reactivated = await tx.conversationMember.updateMany({
        where: { conversationId: found.id, userId: fromId, leftAt: { not: null } },
        data: { leftAt: null },
      });
      return { conv: found, joined: reactivated.count > 0 ? [fromId] : [] };
    });
    // Sau khi commit: socket đang nối của người mới vào phải được thêm vào phòng.
    for (const userId of joined) {
      this.events.emit(CHAT_EVENTS.memberAdded, { conversationId: conv.id, userId } satisfies ChatMemberAddedEvent);
    }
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

    const managed = new Set(await this.classes.listManagedSectionIds(userId));
    const sectionIds = [...new Set(convs.flatMap((c) => (c.sectionId ? [c.sectionId] : [])))];
    const sections = new Map(await Promise.all(sectionIds.map(async (id) => [id, await this.classes.getSectionBrief(id)] as const)));

    return Promise.all(
      convs.map(async (c) => {
        const section = c.sectionId ? sections.get(c.sectionId) : undefined;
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
          peer: c.type === 'DIRECT' && peerUser ? { id: peerUser.id, name: peerUser.name, avatarUrl: avatarUrlOf(peerUser) } : null,
          lastMessage: last ? (await this.toMessageDtos([last]))[0] : null,
          unreadCount,
          readOnly: !!section && (section.status === 'ARCHIVED' || (c.type === 'ANNOUNCEMENT' && section.lecturerId !== userId)),
          canPin: !!section && section.status !== 'ARCHIVED' && managed.has(section.id),
          sectionStatus: section?.status ?? null,
          createdAt: c.createdAt.toISOString(),
        };
      }),
    );
  }
}
