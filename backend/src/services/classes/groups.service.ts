import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, compareVnName, type ChatMemberAddedEvent, type GroupDto, type GroupProposal } from '@utt/shared';
import { isUniqueViolation, PrismaService } from '../../config/prisma.service';
import { groupsSchema } from '../../models/class.model';
import { conflict, forbidden, invalid } from '../../utils/errors';
import { OLDEST_FIRST } from '../../utils/pagination';
import { parseInput } from '../../utils/validation';
import { MembershipService } from '../chat/membership.service';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';

const GROUP_TAKEN = 'Có sinh viên đã thuộc một nhóm khác của lớp này.';

interface GroupRow {
  id: string;
  name: string;
  conversationId: string | null;
  userIds: string[];
}

/** Nhóm bài tập của một lớp học phần: mỗi nhóm có một hội thoại ASSIGNMENT; một sinh viên chỉ ở một nhóm mỗi lớp. */
@Injectable()
export class GroupsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly membership: MembershipService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  /** Giảng viên của lớp, lớp trưởng, hoặc ADMIN. Ngược lại 403. */
  async assertCanManage(sectionId: string, actorId: string): Promise<void> {
    if (
      (await this.classes.isSectionLecturer(actorId, sectionId)) ||
      (await this.classes.isSectionLeader(actorId, sectionId))
    )
      return;
    if ((await this.users.findById(actorId))?.role === 'ADMIN') return;
    throw forbidden('Chỉ giảng viên hoặc lớp trưởng mới chia nhóm được.');
  }

  /**
   * Lưu các nhóm và tạo hội thoại ASSIGNMENT cho từng nhóm (thành viên cùng giảng viên của lớp).
   * Thành viên phải là sinh viên ACTIVE của lớp (422); đã ở một nhóm khác của lớp thì 409; lớp ARCHIVED → 409.
   */
  async createGroups(sectionId: string, actorId: string, groups: GroupProposal[]): Promise<GroupDto[]> {
    const brief = await this.classes.getSectionBrief(sectionId);
    await this.assertCanManage(sectionId, actorId);
    const data = parseInput(groupsSchema, groups);
    if (brief.status === 'ARCHIVED') throw conflict('Lớp đã lưu trữ, không chia nhóm được.');

    const all = data.flatMap((g) => g.userIds);
    if (new Set(all).size !== all.length) throw invalid('Một sinh viên không được nằm ở hai nhóm trong cùng yêu cầu.');
    const enrolled = await this.prisma.enrollment.count({
      where: { sectionId, status: 'ACTIVE', userId: { in: all } },
    });
    if (enrolled !== all.length) throw invalid('Có người không thuộc lớp này.');

    const { events, created } = await this.saveGroups(brief, data).catch((e: unknown) => {
      throw isUniqueViolation(e) ? conflict(GROUP_TAKEN) : e;
    });
    // Sau khi commit: socket đang nối của thành viên vào phòng và nhận conversation:new.
    for (const e of events) this.events.emit(CHAT_EVENTS.memberAdded, e satisfies ChatMemberAddedEvent);
    return this.toDtos(sectionId, created);
  }

  /** Tạo nhóm và hội thoại trong một giao dịch; trả về các sự kiện phải phát sau khi commit. */
  private saveGroups(section: { id: string; lecturerId: string; courseName: string }, groups: GroupProposal[]) {
    const sectionId = section.id;
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`groups:${sectionId}`}))`;
      const userIds = groups.flatMap((g) => g.userIds);
      if ((await tx.groupMember.count({ where: { sectionId, userId: { in: userIds } } })) > 0)
        throw conflict(GROUP_TAKEN);
      const events: ChatMemberAddedEvent[] = [];
      const created: GroupRow[] = [];
      for (const { name, userIds } of groups) {
        const title = `${name.startsWith('Nhóm') ? '' : 'Nhóm '}${name} · ${section.courseName}`;
        const chat = await this.membership.createAssignmentConversation(tx, sectionId, title, [
          ...userIds,
          section.lecturerId,
        ]);
        const group = await tx.assignmentGroup.create({
          data: { sectionId, name, conversationId: chat.conversationId },
        });
        await tx.groupMember.createMany({ data: userIds.map((userId) => ({ groupId: group.id, sectionId, userId })) });
        events.push(...chat.events);
        created.push({ id: group.id, name, conversationId: chat.conversationId, userIds });
      }
      return { events, created };
    });
  }

  /** Nhóm của lớp (mọi người xem được lớp đều xem được). */
  async listGroups(sectionId: string): Promise<{ items: GroupDto[]; nextCursor: null }> {
    const rows = await this.prisma.assignmentGroup.findMany({
      where: { sectionId },
      orderBy: OLDEST_FIRST,
      include: { members: { select: { userId: true } } },
    });
    const groups = rows.map((g) => ({
      id: g.id,
      name: g.name,
      conversationId: g.conversationId,
      userIds: g.members.map((m) => m.userId),
    }));
    return { items: await this.toDtos(sectionId, groups), nextCursor: null };
  }

  /**
   * Đề xuất chia ngẫu nhiên các sinh viên ACTIVE chưa có nhóm thành các nhóm cỡ `size` (cỡ chênh nhau tối đa 1). Không lưu gì.
   * `random` chỉ để kiểm thử.
   */
  async randomGroups(sectionId: string, size: number, random: () => number = Math.random): Promise<GroupProposal[]> {
    if (!Number.isInteger(size) || size < 1 || size > 100) throw invalid('Số người mỗi nhóm phải từ 1 đến 100.');
    const rows = await this.prisma.enrollment.findMany({
      where: { sectionId, status: 'ACTIVE', user: { groupMembers: { none: { sectionId } } } },
      select: { userId: true },
    });
    const ids = rows.map((r) => r.userId);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const count = Math.ceil(ids.length / size);
    const out: GroupProposal[] = Array.from({ length: count }, (_, i) => ({ name: `Nhóm ${i + 1}`, userIds: [] }));
    ids.forEach((id, i) => out[i % count].userIds.push(id));
    return out;
  }

  private async toDtos(sectionId: string, groups: GroupRow[]): Promise<GroupDto[]> {
    const users = await this.users.mapByIds(groups.flatMap((g) => g.userIds));
    return groups.map(({ userIds, ...group }) => ({
      ...group,
      sectionId,
      members: userIds
        .flatMap((id) => users.get(id) ?? [])
        .map((u) => ({ id: u.id, name: u.name, studentCode: u.studentCode }))
        .sort((a, b) => compareVnName(a.name, b.name)),
    }));
  }
}
