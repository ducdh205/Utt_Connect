import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMessageCreatedEvent, type MessageUpdatedPayload, type PollDto } from '@utt/shared';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ClassesService } from '../classes/classes.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { assertClean } from '../common/text';
import { PrismaService } from '../common/prisma.service';
import { parseInput } from '../common/validation';
import { SafetyService } from '../moderation/safety.service';
import { ChatService } from './chat.service';

const createSchema = z.object({
  question: z.string({ error: 'Cần có câu hỏi bình chọn.' }).transform((s) => s.normalize('NFC').trim()).pipe(z.string().min(1, 'Câu hỏi không được để trống.').max(200, 'Câu hỏi dài tối đa 200 ký tự.')),
  options: z
    .array(z.string({ error: 'Lựa chọn không hợp lệ.' }).transform((s) => s.normalize('NFC').trim()).pipe(z.string().min(1, 'Lựa chọn không được để trống.').max(100, 'Mỗi lựa chọn dài tối đa 100 ký tự.')), {
      error: 'Cần có danh sách lựa chọn.',
    })
    .min(2, 'Bình chọn cần ít nhất 2 lựa chọn.')
    .max(10, 'Bình chọn có tối đa 10 lựa chọn.')
    .refine((o) => new Set(o).size === o.length, 'Các lựa chọn không được trùng nhau.'),
});

type CreatePollInput = z.input<typeof createSchema>;

/** Bình chọn trong hội thoại: mỗi bình chọn là một tin nhắn; mỗi người một phiếu, đổi phiếu được. */
@Injectable()
export class PollsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chat: ChatService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Thành viên hội thoại tạo được (cùng quy tắc gửi tin: kênh ANNOUNCEMENT chỉ giảng viên, lớp ARCHIVED chỉ đọc). */
  async createPoll(conversationId: string, actorId: string, input: CreatePollInput): Promise<PollDto> {
    const { question, options } = parseInput(createSchema, input ?? {});
    assertClean(question, ...options);
    await this.chat.assertCanPost(actorId, conversationId);
    await this.safety.assertNotRestricted(actorId, 'CHAT');

    const { poll, row } = await this.prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({ data: { conversationId, senderId: actorId, clientId: `poll:${randomUUID()}`, body: question } });
      const poll = await tx.poll.create({ data: { conversationId, messageId: msg.id, createdById: actorId, question, options } });
      await tx.conversationMember.updateMany({ where: { conversationId, userId: actorId }, data: { lastReadMessageId: msg.id } });
      return { poll, row: await tx.message.findUniqueOrThrow({ where: { id: msg.id }, include: { attachments: true } }) };
    });
    const [message] = await this.chat.toMessageDtos([row]);
    this.events.emit(CHAT_EVENTS.messageCreated, { message } satisfies ChatMessageCreatedEvent);
    return this.toDto(poll.id, actorId);
  }

  /** Xem bình chọn: người đọc được hội thoại. Tin chứa bình chọn đã ẩn → 404. */
  async getPoll(userId: string, pollId: string): Promise<PollDto> {
    const poll = await this.findVisible(pollId);
    await this.chat.assertCanRead(userId, poll.conversationId);
    return this.toDto(poll.id, userId);
  }

  async vote(userId: string, pollId: string, optionIndex: number): Promise<PollDto> {
    const poll = await this.findVisible(pollId);
    await this.chat.assertMember(userId, poll.conversationId);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= (poll.options as string[]).length) {
      throw new AppError(422, 'VALIDATION', 'Lựa chọn không hợp lệ.');
    }
    if (poll.closesAt && poll.closesAt <= this.clock.now()) throw new AppError(409, 'CONFLICT', 'Bình chọn đã đóng.');
    const conv = await this.chat.getConversationInfo(poll.conversationId);
    if (conv?.sectionId && (await this.classes.getSectionBrief(conv.sectionId)).status === 'ARCHIVED') {
      throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, chỉ đọc.');
    }
    await this.prisma.pollVote.upsert({
      where: { pollId_userId: { pollId, userId } },
      create: { pollId, userId, optionIndex },
      update: { optionIndex },
    });
    if (poll.messageId) {
      this.events.emit(CHAT_EVENTS.messageUpdated, { id: poll.messageId, conversationId: poll.conversationId, pollId } satisfies MessageUpdatedPayload);
    }
    return this.toDto(pollId, userId);
  }

  private async findVisible(pollId: string) {
    const poll = await this.prisma.poll.findUnique({ where: { id: pollId }, include: { message: { select: { hiddenAt: true } } } });
    if (!poll || poll.message?.hiddenAt) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình chọn.');
    return poll;
  }

  private async toDto(pollId: string, viewerId: string): Promise<PollDto> {
    const poll = await this.prisma.poll.findUniqueOrThrow({ where: { id: pollId } });
    const texts = poll.options as string[];
    const counts = await this.prisma.pollVote.groupBy({ by: ['optionIndex'], where: { pollId }, _count: { _all: true } });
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
