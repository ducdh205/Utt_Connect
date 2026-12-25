import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { conflict, forbidden } from '../../utils/errors';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';

/** Quyền trong hội thoại: ai là thành viên, ai được đọc, ai được gửi. */
@Injectable()
export class ChatAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
  ) {}

  private findMember(userId: string, conversationId: string) {
    return this.prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  }

  getConversationInfo(conversationId: string) {
    return this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, type: true, sectionId: true, title: true },
    });
  }

  /** Thành viên hiện tại: có trong hội thoại và chưa rời (leftAt rỗng). */
  async isActiveMember(userId: string, conversationId: string): Promise<boolean> {
    const member = await this.findMember(userId, conversationId);
    return !!member && !member.leftAt;
  }

  async listActiveConversationIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.conversationMember.findMany({
      where: { userId, leftAt: null },
      select: { conversationId: true },
    });
    return rows.map((r) => r.conversationId);
  }

  async listActiveMemberIds(conversationId: string): Promise<string[]> {
    const rows = await this.prisma.conversationMember.findMany({
      where: { conversationId, leftAt: null },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  /**
   * Thành viên hiện tại đọc được. Lớp đã lưu trữ còn cho người cũ đọc nếu lúc lưu trữ họ vẫn ở trong hội thoại
   * (leftAt >= archivedAt).
   */
  async canRead(userId: string, conversationId: string): Promise<boolean> {
    const member = await this.findMember(userId, conversationId);
    if (!member) return false;
    if (!member.leftAt) return true;
    const conv = await this.getConversationInfo(conversationId);
    if (!conv?.sectionId) return false;
    const section = await this.classes.getSectionBrief(conv.sectionId);
    return section.status === 'ARCHIVED' && !!section.archivedAt && member.leftAt >= section.archivedAt;
  }

  async assertMember(userId: string, conversationId: string): Promise<void> {
    if (!(await this.isActiveMember(userId, conversationId))) throw forbidden('Bạn không còn trong hội thoại này.');
  }

  async assertCanRead(userId: string, conversationId: string): Promise<void> {
    if (!(await this.canRead(userId, conversationId))) throw forbidden('Bạn không còn trong hội thoại này.');
  }

  /** Đoạn chat riêng mà hai bên chặn nhau thì không đưa chữ mới sang được, dù là gửi tin hay sửa tin cũ. */
  async assertNotBlocked(userId: string, conv: { id: string; type: string } | null): Promise<void> {
    if (conv?.type !== 'DIRECT') return;
    for (const peerId of await this.listActiveMemberIds(conv.id)) {
      if (peerId !== userId && (await this.safety.isBlocked(userId, peerId)))
        throw forbidden('Bạn không thể nhắn tin cho người này.');
    }
  }

  /**
   * Gửi tin: phải là thành viên hiện tại. Kênh ANNOUNCEMENT chỉ giảng viên của lớp đăng; lớp ARCHIVED chỉ đọc;
   * hội thoại DIRECT thì hai bên không được chặn nhau.
   */
  async assertCanPost(userId: string, conversationId: string): Promise<void> {
    await this.assertMember(userId, conversationId);
    const conv = await this.getConversationInfo(conversationId);
    await this.assertNotBlocked(userId, conv);
    if (!conv?.sectionId) return;
    const section = await this.classes.getSectionBrief(conv.sectionId);
    if (conv.type === 'ANNOUNCEMENT' && section.lecturerId !== userId)
      throw forbidden('Chỉ giảng viên của lớp mới đăng được thông báo.');
    if (section.status === 'ARCHIVED') throw conflict('Lớp đã lưu trữ, chỉ đọc.');
  }
}
