import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CHAT_EVENTS, compareVnName, type ChatMemberAddedEvent, type GroupDto, type GroupProposal } from '@utt/shared';
import { z } from 'zod';
import { MembershipService } from '../chat/membership.service';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';

const MAX_GROUPS = 50;
const groupsSchema = z
  .array(
    z.object({
      name: z.string({ error: 'Tên nhóm không hợp lệ.' }).transform((s) => s.normalize('NFC').trim()).pipe(z.string().min(1, 'Tên nhóm không được để trống.').max(100, 'Tên nhóm dài tối đa 100 ký tự.')),
      userIds: z.array(z.string({ error: 'Danh sách thành viên không hợp lệ.' }), { error: 'Danh sách thành viên không hợp lệ.' }).min(1, 'Mỗi nhóm cần ít nhất một thành viên.'),
    }),
    { error: 'Danh sách nhóm không hợp lệ.' },
  )
  .min(1, 'Cần có ít nhất một nhóm.')
  .max(MAX_GROUPS, `Tối đa ${MAX_GROUPS} nhóm mỗi lần.`);

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === 'P2002';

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
    if ((await this.classes.isSectionLecturer(actorId, sectionId)) || (await this.classes.isSectionLeader(actorId, sectionId))) return;
    if ((await this.users.findById(actorId))?.role === 'ADMIN') return;
    throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên hoặc lớp trưởng mới chia nhóm được.');
  }

  /**
   * Lưu các nhóm và tạo hội thoại ASSIGNMENT cho từng nhóm (thành viên cùng giảng viên của lớp).
   * Thành viên phải là sinh viên ACTIVE của lớp (422); đã ở một nhóm khác của lớp thì 409; lớp ARCHIVED → 409.
   */
  async createGroups(sectionId: string, actorId: string, groups: GroupProposal[]): Promise<GroupDto[]> {
    const brief = await this.classes.getSectionBrief(sectionId);
    await this.assertCanManage(sectionId, actorId);
    const parsed = groupsSchema.safeParse(groups);
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    if (brief.status === 'ARCHIVED') throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, không chia nhóm được.');

    const all = parsed.data.flatMap((g) => g.userIds);
    if (new Set(all).size !== all.length) throw new AppError(422, 'VALIDATION', 'Một sinh viên không được nằm ở hai nhóm trong cùng yêu cầu.');
    const enrolled = await this.prisma.enrollment.count({ where: { sectionId, status: 'ACTIVE', userId: { in: all } } });
    if (enrolled !== all.length) throw new AppError(422, 'VALIDATION', 'Có người không thuộc lớp này.');

    let events: ChatMemberAddedEvent[] = [];
    let created: { id: string; name: string; conversationId: string; userIds: string[] }[] = [];
    try {
      ({ events, created } = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`groups:${sectionId}`}))`;
        if ((await tx.groupMember.count({ where: { sectionId, userId: { in: all } } })) > 0) {
          throw new AppError(409, 'CONFLICT', 'Có sinh viên đã thuộc một nhóm khác của lớp này.');
        }
        const events: ChatMemberAddedEvent[] = [];
        const created: { id: string; name: string; conversationId: string; userIds: string[] }[] = [];
        for (const g of parsed.data) {
          const conv = await this.membership.createAssignmentConversation(tx, sectionId, `${g.name.startsWith('Nhóm') ? '' : 'Nhóm '}${g.name} · ${brief.courseName}`, [...g.userIds, brief.lecturerId]);
          events.push(...conv.events);
          const group = await tx.assignmentGroup.create({ data: { sectionId, name: g.name, conversationId: conv.conversationId } });
          await tx.groupMember.createMany({ data: g.userIds.map((userId) => ({ groupId: group.id, sectionId, userId })) });
          created.push({ id: group.id, name: g.name, conversationId: conv.conversationId, userIds: g.userIds });
        }
        return { events, created };
      }));
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError(409, 'CONFLICT', 'Có sinh viên đã thuộc một nhóm khác của lớp này.');
      throw e;
    }
    // Sau khi commit: socket đang nối của thành viên vào phòng và nhận conversation:new.
    for (const e of events) this.events.emit(CHAT_EVENTS.memberAdded, e satisfies ChatMemberAddedEvent);
    const names = await this.nameMap(created.flatMap((g) => g.userIds));
    return created.map((g) => ({
      id: g.id,
      sectionId,
      name: g.name,
      conversationId: g.conversationId,
      members: g.userIds.flatMap((id) => (names.has(id) ? [names.get(id)!] : [])).sort((a, b) => compareVnName(a.name, b.name)),
    }));
  }

  /** Nhóm của lớp (mọi người xem được lớp đều xem được). */
  async listGroups(sectionId: string): Promise<{ items: GroupDto[]; nextCursor: null }> {
    const rows = await this.prisma.assignmentGroup.findMany({
      where: { sectionId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { members: { select: { userId: true } } },
    });
    const names = await this.nameMap(rows.flatMap((g) => g.members.map((m) => m.userId)));
    return {
      items: rows.map((g) => ({
        id: g.id,
        sectionId,
        name: g.name,
        conversationId: g.conversationId,
        members: g.members.flatMap((m) => (names.has(m.userId) ? [names.get(m.userId)!] : [])).sort((a, b) => compareVnName(a.name, b.name)),
      })),
      nextCursor: null,
    };
  }

  /**
   * Đề xuất chia ngẫu nhiên các sinh viên ACTIVE chưa có nhóm thành các nhóm cỡ `size` (cỡ chênh nhau tối đa 1). Không lưu gì.
   * `random` chỉ để kiểm thử.
   */
  async randomGroups(sectionId: string, size: number, random: () => number = Math.random): Promise<GroupProposal[]> {
    if (!Number.isInteger(size) || size < 1 || size > 100) throw new AppError(422, 'VALIDATION', 'Số người mỗi nhóm phải từ 1 đến 100.');
    const rows = await this.prisma.enrollment.findMany({ where: { sectionId, status: 'ACTIVE', user: { groupMembers: { none: { sectionId } } } }, select: { userId: true } });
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

  private async nameMap(ids: string[]) {
    const users = await this.users.findByIds([...new Set(ids)]);
    return new Map(users.map((u) => [u.id, { id: u.id, name: u.name, studentCode: u.studentCode }]));
  }
}
