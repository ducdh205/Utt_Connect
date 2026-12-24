import { Inject, Injectable } from '@nestjs/common';
import type { Page, SocialGroupDto, SocialGroupMemberDto } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import type { GroupRole, Prisma, SocialGroupMember } from '../../generated/prisma/client';
import { notBlockedWith } from '../../models/block.model';
import { toAuthor } from '../../models/feed.model';
import { groupNotifySchema, memberRoleSchema, memberStatusSchema } from '../../models/group.model';
import { conflict, forbidden, notFound } from '../../utils/errors';
import { clampLimit, paginate, type PageOptions } from '../../utils/pagination';
import { parseInput } from '../../utils/validation';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { GroupAccessService, type GroupView } from './group-access.service';
import { SocialGroupsService } from './social-groups.service';

type Tx = Prisma.TransactionClient;
const NOT_MEMBER = 'Người này không phải thành viên của nhóm.';

/**
 * Vào, rời, mời, duyệt, cấm và phân quyền. Mọi thay đổi khóa dòng của nhóm trước rồi mới đọc quyền, nên hai người thao
 * tác cùng lúc không làm nhóm mất trưởng hay có hai trưởng.
 */
@Injectable()
export class GroupMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GroupAccessService,
    private readonly groups: SocialGroupsService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Công khai hoặc được mời: vào ngay. Riêng tư: gửi yêu cầu chờ duyệt. */
  async join(userId: string, groupId: string): Promise<SocialGroupDto> {
    const requested = await this.locked(userId, groupId, async (tx, { group, membership }) => {
      if (membership?.status === 'BANNED') throw forbidden('Bạn đã bị cấm vào nhóm này.');
      if (membership?.status === 'INVITED') await this.activate(tx, membership.id);
      if (membership) return null;
      const open = group.visibility === 'PUBLIC';
      await tx.socialGroupMember.create({
        data: { groupId, userId, status: open ? 'ACTIVE' : 'REQUESTED', joinedAt: open ? this.clock.now() : null },
      });
      return open ? null : group.name;
    });
    if (requested !== null) {
      const managers = await this.prisma.socialGroupMember.findMany({
        where: { groupId, status: 'ACTIVE', role: { in: ['LEADER', 'DEPUTY'] } },
        select: { userId: true },
      });
      await this.notify(
        managers.map((m) => m.userId),
        'group.requested',
        groupId,
        `${await this.nameOf(userId)} xin vào nhóm ${requested}`,
        'Bấm để duyệt.',
        `/groups/${groupId}?tab=manage`,
      );
    }
    return this.groups.get(userId, groupId);
  }

  /**
   * Rời nhóm, hủy yêu cầu hoặc từ chối lời mời. `seenStatus` là trạng thái người bấm đang thấy: bấm Hủy yêu cầu đúng lúc
   * vừa được duyệt thì không thành rời nhóm.
   */
  async leave(userId: string, groupId: string, seenStatus: unknown): Promise<void> {
    const seen = parseInput(memberStatusSchema, seenStatus);
    await this.locked(userId, groupId, async (tx, { membership }) => {
      if (!membership) return;
      if (membership.status === 'BANNED') throw forbidden('Bạn đã bị cấm vào nhóm này.');
      if (membership.status !== seen)
        throw conflict(
          membership.status === 'ACTIVE'
            ? 'Bạn vừa được vào nhóm này. Muốn rời thì chọn Rời nhóm.'
            : 'Yêu cầu hoặc lời mời của bạn vừa thay đổi, hãy xem lại.',
        );
      if (membership.role === 'LEADER') throw conflict('Hãy chuyển quyền trưởng nhóm trước khi rời.');
      await tx.socialGroupMember.delete({ where: { id: membership.id } });
    });
  }

  /** Người đang xin vào mà được mời thì vào thẳng. */
  async invite(actorId: string, groupId: string, userId: string): Promise<void> {
    const target = await this.users.findById(userId);
    if (target?.status !== 'ACTIVE') throw notFound('Không tìm thấy người dùng này.');
    if (await this.safety.isBlocked(actorId, userId)) throw forbidden('Bạn không thể mời người này.');
    const done = await this.locked(actorId, groupId, async (tx, view) => {
      if (view.group.visibility === 'PUBLIC') this.access.assertMember(view);
      else this.access.assertManager(view);
      const current = await this.find(tx, groupId, userId);
      if (current?.status === 'BANNED') throw conflict('Người này đang bị cấm vào nhóm.');
      if (current?.status === 'ACTIVE') throw conflict('Người này đã là thành viên của nhóm.');
      if (current?.status === 'INVITED') return null;
      if (current) await this.activate(tx, current.id);
      else await tx.socialGroupMember.create({ data: { groupId, userId, status: 'INVITED' } });
      return { name: view.group.name, joined: !!current };
    });
    if (!done) return;
    if (done.joined) return this.notifyApproved(userId, groupId, done.name);
    const title = `${await this.nameOf(actorId)} mời bạn vào nhóm ${done.name}`;
    await this.notify([userId], 'group.invited', groupId, title, 'Bấm để xem nhóm.', `/groups/${groupId}`);
  }

  async approve(actorId: string, groupId: string, userId: string): Promise<void> {
    const name = await this.locked(actorId, groupId, async (tx, view) => {
      this.access.assertManager(view);
      const current = await this.find(tx, groupId, userId);
      if (current?.status !== 'REQUESTED') throw conflict('Yêu cầu này không còn nữa.');
      await this.activate(tx, current.id);
      return view.group.name;
    });
    await this.notifyApproved(userId, groupId, name);
  }

  /**
   * Mời ra, từ chối yêu cầu, rút lời mời hoặc bỏ cấm: người đó trở lại thành người ngoài. `seenStatus` là trạng thái người
   * bấm đang thấy, cho biết họ định làm việc nào; trang đã cũ thì 409, không đoán.
   */
  async remove(actorId: string, groupId: string, userId: string, seenStatus: unknown): Promise<void> {
    const seen = parseInput(memberStatusSchema, seenStatus);
    await this.locked(actorId, groupId, async (tx, view) => {
      this.access.assertManager(view);
      const current = await this.find(tx, groupId, userId);
      if (current?.status !== seen) throw conflict('Người này vừa rời đi hoặc đã được người khác xử lý.');
      this.assertOutranks(view, current);
      await tx.socialGroupMember.delete({ where: { id: current.id } });
    });
  }

  async ban(actorId: string, groupId: string, userId: string): Promise<void> {
    if (!(await this.users.findById(userId))) throw notFound('Không tìm thấy người dùng này.');
    await this.locked(actorId, groupId, async (tx, view) => {
      this.access.assertManager(view);
      const current = await this.find(tx, groupId, userId);
      if (current) this.assertOutranks(view, current);
      const banned = { status: 'BANNED', role: 'MEMBER', joinedAt: null } as const;
      await tx.socialGroupMember.upsert({
        where: { groupId_userId: { groupId, userId } },
        update: banned,
        create: { groupId, userId, ...banned },
      });
    });
  }

  async setNotify(userId: string, groupId: string, input: unknown): Promise<SocialGroupDto> {
    await this.access.requireMember(userId, groupId);
    const { level } = parseInput(groupNotifySchema, input);
    await this.prisma.socialGroupMember.updateMany({
      where: { groupId, userId, status: 'ACTIVE' },
      data: { notify: level },
    });
    return this.groups.get(userId, groupId);
  }

  /** Phong hoặc bỏ phó nhóm. Trưởng nhóm thì dùng `transfer`. */
  async setRole(actorId: string, groupId: string, userId: string, input: unknown): Promise<void> {
    const role = parseInput(memberRoleSchema, input);
    const changed = await this.locked(actorId, groupId, async (tx, view) => {
      this.access.assertLeader(view);
      const current = await this.requireActive(tx, groupId, userId);
      if (current.role === 'LEADER') throw conflict('Hãy chuyển quyền trưởng nhóm cho người khác.');
      if (current.role === role) return null;
      await tx.socialGroupMember.update({ where: { id: current.id }, data: { role } });
      return view.group.name;
    });
    if (changed !== null) await this.notifyRole(userId, groupId, changed, role);
  }

  /** Trao quyền trưởng nhóm; trưởng cũ thành phó nhóm và không được báo, vì chính họ vừa bấm. */
  async transfer(actorId: string, groupId: string, userId: string): Promise<void> {
    const name = await this.locked(actorId, groupId, async (tx, view) => {
      this.access.assertLeader(view);
      const next = await this.requireActive(tx, groupId, userId);
      if (next.role === 'LEADER') throw conflict('Bạn đang là trưởng nhóm.');
      // Hạ người cũ trước: CSDL chỉ cho mỗi nhóm một trưởng.
      await tx.socialGroupMember.update({
        where: { groupId_userId: { groupId, userId: actorId } },
        data: { role: 'DEPUTY' },
      });
      await tx.socialGroupMember.update({ where: { id: next.id }, data: { role: 'LEADER' } });
      return view.group.name;
    });
    await this.notifyRole(userId, groupId, name, 'LEADER');
  }

  /** Trưởng, phó rồi tới thành viên, vào trước đứng trước. Yêu cầu, lời mời, danh sách cấm chỉ trưởng và phó xem được. */
  async list(
    viewerId: string,
    groupId: string,
    { status: rawStatus, ...page }: PageOptions & { status?: string } = {},
  ): Promise<Page<SocialGroupMemberDto>> {
    const status = parseInput(memberStatusSchema, rawStatus ?? 'ACTIVE');
    const { isManager } =
      status === 'ACTIVE'
        ? await this.access.requireContent(viewerId, groupId)
        : await this.access.requireManager(viewerId, groupId);
    const limit = clampLimit(page.limit, 30);
    const rows = await this.prisma.socialGroupMember.findMany({
      where: {
        groupId,
        status,
        user: isManager ? undefined : notBlockedWith(viewerId),
        // Bỏ đúng dòng mốc, không dùng "skip: 1": người ở dòng mốc vừa bị chặn thì "skip" bỏ nhầm người kế tiếp.
        id: page.cursor ? { not: page.cursor } : undefined,
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(page.cursor && { cursor: { id: page.cursor } }),
    });
    const { items, nextCursor } = paginate(rows, limit, (r) => r.id);
    const users = await this.users.mapByIds(items.map((m) => m.userId));
    return {
      items: items.map((m) => ({
        user: toAuthor(users, m.userId),
        role: m.role,
        status: m.status,
        joinedAt: m.joinedAt?.toISOString() ?? null,
      })),
      nextCursor,
    };
  }

  // ---------- nội bộ ----------

  private locked<T>(actorId: string, groupId: string, work: (tx: Tx, view: GroupView) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "SocialGroup" WHERE "id" = ${groupId} FOR UPDATE`;
      return work(tx, await this.access.requireGroup(actorId, groupId, tx));
    });
  }

  private find(tx: Tx, groupId: string, userId: string): Promise<SocialGroupMember | null> {
    return tx.socialGroupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  }

  private async requireActive(tx: Tx, groupId: string, userId: string): Promise<SocialGroupMember> {
    const current = await this.find(tx, groupId, userId);
    if (current?.status !== 'ACTIVE') throw conflict(NOT_MEMBER);
    return current;
  }

  private activate(tx: Tx, id: string) {
    return tx.socialGroupMember.update({ where: { id }, data: { status: 'ACTIVE', joinedAt: this.clock.now() } });
  }

  /** Không ai đụng được trưởng nhóm; phó nhóm không đụng được phó nhóm. */
  private assertOutranks(view: GroupView, target: SocialGroupMember): void {
    if (target.role === 'LEADER' || (target.role === 'DEPUTY' && !view.isLeader))
      throw forbidden('Bạn không có quyền với trưởng nhóm hoặc phó nhóm.');
  }

  private notifyApproved(userId: string, groupId: string, name: string): Promise<void> {
    return this.notify(
      [userId],
      'group.approved',
      groupId,
      `Bạn đã được vào nhóm ${name}`,
      'Bấm để xem bài viết.',
      `/groups/${groupId}`,
    );
  }

  private notifyRole(userId: string, groupId: string, name: string, role: GroupRole): Promise<void> {
    const titles: Record<GroupRole, string> = {
      LEADER: `Bạn là trưởng nhóm mới của ${name}`,
      DEPUTY: `Bạn được phong phó nhóm của ${name}`,
      MEMBER: `Bạn không còn là phó nhóm của ${name}`,
    };
    return this.notify([userId], 'group.role', groupId, titles[role], 'Bấm để mở nhóm.', `/groups/${groupId}`);
  }

  private notify(
    userIds: string[],
    type: string,
    groupId: string,
    title: string,
    body: string,
    url: string,
  ): Promise<void> {
    return this.notifications.notify(userIds, type, { title, body, url }, { groupId });
  }

  private async nameOf(userId: string): Promise<string> {
    return (await this.users.findById(userId))?.name ?? 'Một người';
  }
}
