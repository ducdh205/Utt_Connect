import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMessageCreatedEvent, type MessageUpdatedPayload, type PollDto } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { type CreatePollInput, pollSchema, WITH_ATTACHMENTS } from '../../models/chat.model';
import { conflict, invalid, notFound } from '../../utils/errors';
import { assertClean } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { ChatAccessService } from './chat-access.service';
import { MessagesService } from './messages.service';

/** Bình chọn trong hội thoại: mỗi bình chọn là một tin nhắn; mỗi người một phiếu, đổi phiếu được. */
@Injectable()
export class PollsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ChatAccessService,
    private readonly messages: MessagesService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Thành viên hội thoại tạo được (cùng quy tắc gửi tin: kênh ANNOUNCEMENT chỉ giảng viên, lớp ARCHIVED chỉ đọc). */
  async createPoll(conversationId: string, actorId: string, input: CreatePollInput): Promise<PollDto> {
    const { question, options } = parseInput(pollSchema, input ?? {});
    assertClean(question, ...options);
    await this.access.assertCanPost(actorId, conversationId);
    await this.safety.assertNotRestricted(actorId, 'CHAT');

    const { poll, row } = await this.prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({
        data: { conversationId, senderId: actorId, clientId: `poll:${randomUUID()}`, body: question },
      });
      const poll = await tx.poll.create({
        data: { conversationId, messageId: msg.id, createdById: actorId, question, options },
      });
      await tx.conversationMember.updateMany({
        where: { conversationId, userId: actorId },
        data: { lastReadMessageId: msg.id },
      });
      return { poll, row: await tx.message.findUniqueOrThrow({ where: { id: msg.id }, include: WITH_ATTACHMENTS }) };
    });
    const [message] = await this.messages.toMessageDtos([row]);
    this.events.emit(CHAT_EVENTS.messageCreated, { message } satisfies ChatMessageCreatedEvent);
    return this.toDto(poll.id, actorId);
  }

  /** Xem bình chọn: người đọc được hội thoại. Tin chứa bình chọn đã ẩn → 404. */
  async getPoll(userId: string, pollId: string): Promise<PollDto> {
    const poll = await this.findVisible(pollId);
    await this.access.assertCanRead(userId, poll.conversationId);
    return this.toDto(poll.id, userId);
  }

  async vote(userId: string, pollId: string, optionIndex: number): Promise<PollDto> {
    const poll = await this.findVisible(pollId);
    await this.access.assertMember(userId, poll.conversationId);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= (poll.options as string[]).length) {
      throw invalid('Lựa chọn không hợp lệ.');
    }
    if (poll.closesAt && poll.closesAt <= this.clock.now()) throw conflict('Bình chọn đã đóng.');
    const conversation = await this.access.getConversationInfo(poll.conversationId);
    if (conversation?.sectionId) await this.classes.assertNotArchived(conversation.sectionId);
    await this.prisma.pollVote.upsert({
      where: { pollId_userId: { pollId, userId } },
      create: { pollId, userId, optionIndex },
      update: { optionIndex },
    });
    if (poll.messageId) {
      this.events.emit(CHAT_EVENTS.messageUpdated, {
        id: poll.messageId,
        conversationId: poll.conversationId,
        pollId,
      } satisfies MessageUpdatedPayload);
    }
    return this.toDto(pollId, userId);
  }

  private async findVisible(pollId: string) {
    const poll = await this.prisma.poll.findUnique({
      where: { id: pollId },
      include: { message: { select: { hiddenAt: true } } },
    });
    if (!poll || poll.message?.hiddenAt) throw notFound('Không tìm thấy bình chọn.');
    return poll;
  }

  private async toDto(pollId: string, viewerId: string): Promise<PollDto> {
    const poll = await this.prisma.poll.findUniqueOrThrow({ where: { id: pollId } });
    const texts = poll.options as string[];
    const counts = await this.prisma.pollVote.groupBy({
      by: ['optionIndex'],
      where: { pollId },
      _count: { _all: true },
    });
    const byIndex = new Map(counts.map((c) => [c.optionIndex, c._count._all]));
    const mine = await this.prisma.pollVote.findUnique({ where: { pollId_userId: { pollId, userId: viewerId } } });
    const options = texts.map((text, i) => ({ text, count: byIndex.get(i) ?? 0 }));
    return {
      id: poll.id,
      conversationId: poll.conversationId,
      messageId: poll.messageId,
      question: poll.question,
      options,
      total: options.reduce((n, o) => n + o.count, 0),
      myVote: mine?.optionIndex ?? null,
      closesAt: poll.closesAt?.toISOString() ?? null,
    };
  }
}
