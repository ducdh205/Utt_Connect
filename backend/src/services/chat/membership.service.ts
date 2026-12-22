import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { CHAT_EVENTS, type ChatMemberAddedEvent, type ChatMemberRemovedEvent } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { ENV, type Env } from '../../config/env';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { ROSTER_APPLIED, type RosterAppliedEvent } from '../../models/roster.model';
import { unique } from '../../utils/collections';
import { errorStack } from '../../utils/errors';
import { ClassesService } from '../classes/classes.service';

const SECTION_TYPES = ['SECTION', 'ANNOUNCEMENT'] as const;

@Injectable()
export class MembershipService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MembershipService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Dữ liệu seed chưa có hội thoại lớp: bật CHAT_SYNC_ON_BOOT=true để đồng bộ khi khởi động (mặc định tắt). Lỗi được ghi log. */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.CHAT_SYNC_ON_BOOT) return;
    try {
      for (const id of await this.classes.listAllSectionIds()) await this.syncSectionMembers(id);
    } catch (e) {
      this.logger.error(`Đồng bộ hội thoại lớp lúc khởi động lỗi: ${errorStack(e)}`);
    }
  }

  /**
   * Tạo hội thoại ASSIGNMENT của một nhóm bài tập trong giao dịch `tx` của người gọi. Trả về id hội thoại và các sự kiện
   * `chat.member.added` mà người gọi phải phát SAU KHI giao dịch commit (để socket đang nối của thành viên vào phòng).
   */
  async createAssignmentConversation(
    tx: Prisma.TransactionClient,
    sectionId: string,
    title: string,
    memberIds: string[],
  ): Promise<{ conversationId: string; events: ChatMemberAddedEvent[] }> {
    const conv = await tx.conversation.create({ data: { type: 'ASSIGNMENT', sectionId, title } });
    const ids = unique(memberIds);
    await tx.conversationMember.createMany({ data: ids.map((userId) => ({ conversationId: conv.id, userId })) });
    return { conversationId: conv.id, events: ids.map((userId) => ({ conversationId: conv.id, userId })) };
  }

  @OnEvent(ROSTER_APPLIED)
  async onRosterApplied(event: RosterAppliedEvent): Promise<void> {
    const ids = new Set([...event.sectionIds, ...event.removed.map((r) => r.sectionId)]);
    for (const sectionId of ids) {
      try {
        await this.syncSectionMembers(sectionId);
      } catch (e) {
        this.logger.error(`Đồng bộ thành viên lớp ${sectionId} lỗi: ${errorStack(e)}`);
      }
    }
  }

  /**
   * Bảo đảm lớp có một hội thoại SECTION và một ANNOUNCEMENT, thành viên = sinh viên ACTIVE + giảng viên.
   * Người không còn thuộc lớp bị đặt leftAt và phát `chat.member.removed` (mỗi hội thoại một lần).
   */
  async syncSectionMembers(sectionId: string): Promise<{ added: string[]; removed: string[] }> {
    const now = this.clock.now();

    const { added, addedEvents, removed } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`section:${sectionId}`}))`;
      // Đọc danh sách lớp SAU khi giữ khóa (read committed thấy mọi commit mới nhất), để lần đồng bộ chậm
      // không ghi đè bằng danh sách cũ, ví dụ đặt lại leftAt cho sinh viên vừa rút.
      const brief = await this.classes.getSectionBrief(sectionId);
      const desired = new Set(await this.classes.listParticipantIds(sectionId));
      const titles = {
        SECTION: `${brief.courseName} (${brief.code})`,
        ANNOUNCEMENT: `Thông báo: ${brief.courseName} (${brief.code})`,
      };
      const added = new Set<string>();
      const addedEvents: ChatMemberAddedEvent[] = [];
      const removed: ChatMemberRemovedEvent[] = [];
      for (const type of SECTION_TYPES) {
        const conv =
          (await tx.conversation.findFirst({ where: { sectionId, type }, orderBy: { createdAt: 'asc' } })) ??
          (await tx.conversation.create({ data: { type, sectionId, title: titles[type] } }));
        const rows = await tx.conversationMember.findMany({ where: { conversationId: conv.id } });
        const byUser = new Map(rows.map((r) => [r.userId, r]));

        for (const userId of desired) {
          const row = byUser.get(userId);
          if (!row) {
            await tx.conversationMember.create({ data: { conversationId: conv.id, userId } });
            added.add(userId);
            addedEvents.push({ conversationId: conv.id, userId });
          } else if (row.leftAt) {
            await tx.conversationMember.update({ where: { id: row.id }, data: { leftAt: null } });
            added.add(userId);
            addedEvents.push({ conversationId: conv.id, userId });
          }
        }
        for (const row of rows) {
          if (!row.leftAt && !desired.has(row.userId)) {
            await tx.conversationMember.update({ where: { id: row.id }, data: { leftAt: now } });
            removed.push({ conversationId: conv.id, userId: row.userId });
          }
        }
      }
      return { added: [...added], addedEvents, removed };
    });

    for (const e of addedEvents) this.events.emit(CHAT_EVENTS.memberAdded, e satisfies ChatMemberAddedEvent);
    for (const e of removed) this.events.emit(CHAT_EVENTS.memberRemoved, e satisfies ChatMemberRemovedEvent);
    return { added, removed: unique(removed.map((r) => r.userId)) };
  }
}
