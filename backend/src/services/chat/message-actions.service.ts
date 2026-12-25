import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CHAT_EVENTS,
  type MessageDto,
  type MessageHiddenEvent,
  type MessageUpdatedPayload,
  type Page,
} from '@utt/shared';
import { randomUUID } from 'node:crypto';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { forwardSchema, sendMessageSchema, WITH_ATTACHMENTS, type MessageRow } from '../../models/chat.model';
import { unique } from '../../utils/collections';
import { conflict, forbidden, invalid, notFound } from '../../utils/errors';
import { assertClean } from '../../utils/text';
import { DAY_MS } from '../../utils/time';
import { parseInput } from '../../utils/validation';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { ChatAccessService } from './chat-access.service';
import { MessagesService } from './messages.service';

/** Sửa và thu hồi được trong 24 giờ sau khi gửi. */
const EDIT_WINDOW_MS = DAY_MS;
const PINNED_MAX = 20;

/** Thao tác trên tin đã gửi: chuyển tiếp, sửa, thu hồi, ghim, ẩn. */
@Injectable()
export class MessageActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessagesService,
    private readonly access: ChatAccessService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Chuyển tiếp một tin mình đọc được sang các hội thoại mình gửi được.
   * Tệp đính kèm được chép thành bản ghi mới (dùng chung nội dung trong kho), nên quyền tải theo hội thoại đích.
   */
  async forwardMessage(userId: string, messageId: string, conversationIds: unknown): Promise<MessageDto[]> {
    const targets = unique(parseInput(forwardSchema, conversationIds));
    const message = await this.requireVisible(messageId);
    await this.access.assertCanRead(userId, message.conversationId);
    await this.assertNotPoll(messageId, 'Không chuyển tiếp được tin bình chọn.');
    // Kiểm tra hết trước khi gửi, để không gửi dở dang.
    for (const id of targets) await this.access.assertCanPost(userId, id);

    const sent: MessageDto[] = [];
    for (const conversationId of targets) {
      const copies = await Promise.all(
        message.attachments.map(({ storageKey, name, mime, size }) =>
          this.prisma.attachment.create({
            data: { uploaderId: userId, storageKey, name, mime, size },
            select: { id: true },
          }),
        ),
      );
      const input = {
        conversationId,
        clientId: `fwd-${randomUUID()}`,
        body: message.body,
        attachmentIds: copies.map((c) => c.id),
      };
      sent.push(await this.messages.sendMessage(userId, input, { forwarded: true }));
    }
    return sent;
  }

  async editMessage(userId: string, messageId: string, body: unknown): Promise<MessageDto> {
    const message = await this.requireVisible(messageId);
    if (message.senderId !== userId) throw forbidden('Bạn chỉ sửa được tin nhắn của mình.');
    await this.assertNotPoll(messageId, 'Không sửa được tin bình chọn.');
    if (this.isTooOld(message)) throw conflict('Chỉ sửa được tin nhắn gửi trong vòng 24 giờ.');
    const text = parseInput(sendMessageSchema.shape.body, body).normalize('NFC').trim();
    if (!text && message.attachments.length === 0) throw invalid('Tin nhắn không được để trống.');
    assertClean(text);
    await this.access.assertNotBlocked(userId, await this.access.getConversationInfo(message.conversationId));
    await this.safety.assertNotRestricted(userId, 'CHAT');

    const editedAt = this.clock.now();
    const row = await this.prisma.message.update({
      where: { id: messageId },
      data: { body: text, editedAt },
      include: WITH_ATTACHMENTS,
    });
    this.emitUpdated({ id: row.id, conversationId: row.conversationId, body: text, editedAt: editedAt.toISOString() });
    return (await this.messages.toMessageDtos([row]))[0];
  }

  /** Người gửi thu hồi tin của mình: tin biến mất với mọi thành viên. */
  async recallMessage(userId: string, messageId: string): Promise<void> {
    const message = await this.requireVisible(messageId);
    if (message.senderId !== userId) throw forbidden('Bạn chỉ thu hồi được tin nhắn của mình.');
    if (this.isTooOld(message)) throw conflict('Chỉ thu hồi được tin nhắn gửi trong vòng 24 giờ.');
    await this.prisma.message.update({ where: { id: messageId }, data: { recalledAt: this.clock.now() } });
    await this.hideMessage(messageId);
  }

  /** Giờ gửi do cơ sở dữ liệu đặt theo đồng hồ thật, nên so với giờ thật chứ không dùng đồng hồ demo. */
  private isTooOld(message: { createdAt: Date }): boolean {
    return Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MS;
  }

  /** Giảng viên hoặc lớp trưởng ghim / bỏ ghim tin trong hội thoại của lớp. */
  async pinMessage(actorId: string, messageId: string, pinned: boolean): Promise<void> {
    const { conversationId } = await this.requireVisible(messageId);
    const sectionId = (await this.access.getConversationInfo(conversationId))?.sectionId;
    const allowed =
      !!sectionId &&
      ((await this.classes.isSectionLecturer(actorId, sectionId)) ||
        (await this.classes.isSectionLeader(actorId, sectionId)));
    if (!allowed) throw forbidden('Chỉ giảng viên hoặc lớp trưởng của lớp mới ghim được tin nhắn.');
    await this.access.assertMember(actorId, conversationId);
    await this.classes.assertNotArchived(sectionId);

    const pinnedAt = pinned ? this.clock.now() : null;
    await this.prisma.message.update({ where: { id: messageId }, data: { pinnedAt } });
    this.emitUpdated({ id: messageId, conversationId, pinnedAt: pinnedAt?.toISOString() ?? null });
  }

  /** Các tin đang ghim, mới ghim trước. */
  async listPinned(userId: string, conversationId: string): Promise<Page<MessageDto>> {
    await this.access.assertCanRead(userId, conversationId);
    const rows = await this.prisma.message.findMany({
      where: { conversationId, hiddenAt: null, pinnedAt: { not: null } },
      orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
      take: PINNED_MAX,
      include: WITH_ATTACHMENTS,
    });
    return { items: await this.messages.toMessageDtos(rows), nextCursor: null };
  }

  /** Ẩn tin và báo cho client đang mở hội thoại. Tin đã ẩn rồi thì không làm gì. */
  async hideMessage(messageId: string): Promise<void> {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { conversationId: true },
    });
    if (!message) throw notFound('Không tìm thấy tin nhắn.');
    const hidden = await this.prisma.message.updateMany({
      where: { id: messageId, hiddenAt: null },
      data: { hiddenAt: this.clock.now() },
    });
    if (hidden.count === 0) return;
    this.events.emit(CHAT_EVENTS.messageHidden, {
      conversationId: message.conversationId,
      messageId,
    } satisfies MessageHiddenEvent);
  }

  /** Bỏ ẩn tin bị ẩn nhầm; tin người gửi đã tự thu hồi thì giữ nguyên. */
  async unhideMessage(messageId: string): Promise<void> {
    await this.prisma.message.updateMany({ where: { id: messageId, recalledAt: null }, data: { hiddenAt: null } });
  }

  private async requireVisible(messageId: string): Promise<MessageRow> {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, hiddenAt: null },
      include: WITH_ATTACHMENTS,
    });
    if (!message) throw notFound('Không tìm thấy tin nhắn.');
    return message;
  }

  private async assertNotPoll(messageId: string, message: string): Promise<void> {
    if (await this.prisma.poll.count({ where: { messageId } })) throw invalid(message);
  }

  private emitUpdated(payload: MessageUpdatedPayload): void {
    this.events.emit(CHAT_EVENTS.messageUpdated, payload);
  }
}
