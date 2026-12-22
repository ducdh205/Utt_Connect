import { Injectable } from '@nestjs/common';
import { compareVnName, type ReadersDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { forbidden, notFound } from '../../utils/errors';
import { type Anchor } from '../../utils/pagination';
import { ClassesService } from '../classes/classes.service';
import { UsersService } from '../users/users.service';
import { ChatAccessService } from './chat-access.service';

/** `a` ở cùng vị trí hoặc sau `b` theo (createdAt, id). */
const isAtOrAfter = (a: Anchor, b: Anchor) =>
  a.createdAt > b.createdAt || (a.createdAt.getTime() === b.createdAt.getTime() && a.id >= b.id);

/** Đánh dấu đã đọc và xem ai đã đọc. */
@Injectable()
export class ReadReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ChatAccessService,
    private readonly classes: ClassesService,
    private readonly users: UsersService,
  ) {}

  /** Đánh dấu đã đọc đến `messageId` (chỉ tiến, không lùi). */
  async markRead(userId: string, conversationId: string, messageId: string): Promise<void> {
    await this.access.assertMember(userId, conversationId);
    const target = await this.prisma.message.findFirst({ where: { id: messageId, conversationId } });
    if (!target) throw notFound('Không tìm thấy tin nhắn.');
    const key = { conversationId_userId: { conversationId, userId } };
    const { lastReadMessageId } = await this.prisma.conversationMember.findUniqueOrThrow({ where: key });
    const current = lastReadMessageId
      ? await this.prisma.message.findUnique({ where: { id: lastReadMessageId } })
      : null;
    if (current && isAtOrAfter(current, target)) return;
    await this.prisma.conversationMember.update({ where: key, data: { lastReadMessageId: target.id } });
  }

  /**
   * Ai đã đọc và chưa đọc một tin. Người gửi tin hoặc giảng viên của lớp mới xem được;
   * người xem và người gửi không nằm trong hai danh sách.
   */
  async listReaders(userId: string, conversationId: string, messageId: string): Promise<ReadersDto> {
    const conv = await this.access.getConversationInfo(conversationId);
    if (!conv) throw notFound('Không tìm thấy hội thoại.');
    const target = await this.prisma.message.findFirst({ where: { id: messageId, conversationId, hiddenAt: null } });
    if (!target) throw notFound('Không tìm thấy tin nhắn.');
    const allowed =
      target.senderId === userId
        ? await this.access.isActiveMember(userId, conversationId)
        : !!conv.sectionId && (await this.classes.isSectionLecturer(userId, conv.sectionId));
    if (!allowed) throw forbidden('Chỉ người gửi hoặc giảng viên của lớp mới xem được ai đã đọc tin này.');

    const members = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null, userId: { notIn: [userId, target.senderId] } },
    });
    const lastReadIds = members.flatMap((m) => m.lastReadMessageId ?? []);
    const lastRead = new Map(
      (await this.prisma.message.findMany({ where: { id: { in: lastReadIds } } })).map((m) => [m.id, m]),
    );
    const users = await this.users.mapByIds(members.map((m) => m.userId));

    const result: ReadersDto = { read: [], unread: [] };
    for (const m of members) {
      const user = users.get(m.userId);
      if (!user) continue;
      const last = m.lastReadMessageId ? lastRead.get(m.lastReadMessageId) : undefined;
      const list = last && isAtOrAfter(last, target) ? result.read : result.unread;
      list.push({ id: user.id, name: user.name, studentCode: user.studentCode });
    }
    result.read.sort((a, b) => compareVnName(a.name, b.name));
    result.unread.sort((a, b) => compareVnName(a.name, b.name));
    return result;
  }
}
