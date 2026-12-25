import { Inject, Injectable, Logger } from '@nestjs/common';
import { cleanGroupName, toSearch, type Page, type SocialGroupDto } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { StorageService } from '../../config/storage.service';
import { Prisma } from '../../generated/prisma/client';
import { PHOTO_MIMES, UNUSED_ATTACHMENT } from '../../models/chat.model';
import { WAITING_POST } from '../../models/feed.model';
import { coverUrlOf, groupInclude, groupSchema, groupUpdateSchema, type GroupRow } from '../../models/group.model';
import { IMAGE_INVALID } from '../../models/user.model';
import { pickInOrder } from '../../utils/collections';
import { conflict, errorMessage, invalid } from '../../utils/errors';
import { clampLimit, cursorPage, decodeCursor, NEWEST_FIRST, type PageOptions } from '../../utils/pagination';
import { assertClean, containsPattern } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { SafetyService } from '../moderation/safety.service';
import { GroupAccessService } from './group-access.service';

/** Hội nhóm do người dùng tự lập: lập, tìm, sửa, giải tán. Nhóm bài tập trong lớp nằm ở `classes/groups.service`. */
@Injectable()
export class SocialGroupsService {
  private readonly log = new Logger(SocialGroupsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GroupAccessService,
    private readonly safety: SafetyService,
    private readonly storage: StorageService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Lập là dùng ngay; người lập là trưởng nhóm. */
  async create(userId: string, input: unknown): Promise<SocialGroupDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const data = parseInput(groupSchema, input);
    assertClean(data.name, data.description, data.rules);
    const group = await this.prisma.socialGroup.create({
      data: {
        ...data,
        nameSearch: toSearch(data.name),
        members: { create: { userId, role: 'LEADER', status: 'ACTIVE', joinedAt: this.clock.now() } },
      },
    });
    return this.get(userId, group.id);
  }

  async get(userId: string, groupId: string): Promise<SocialGroupDto> {
    return (await this.toDtos([(await this.access.requireGroup(userId, groupId)).group]))[0];
  }

  /** Khám phá: nhóm công khai và riêng tư, mới lập trước. Nhóm ẩn không có ở đây, kể cả nhóm ẩn của mình. */
  async discover(userId: string, { q, ...page }: PageOptions & { q?: string }): Promise<Page<SocialGroupDto>> {
    const limit = clampLimit(page.limit);
    const needle = toSearch(q ?? '');
    const after = page.cursor ? decodeCursor(page.cursor) : null;
    // Prisma không thoát % và _ trong contains, nên khớp tên bằng LIKE có tham số.
    const hits = await this.prisma.$queryRaw<{ id: string; createdAt: Date }[]>(Prisma.sql`
      SELECT g."id", g."createdAt" FROM "SocialGroup" g
      WHERE g."hiddenAt" IS NULL AND g."visibility" <> 'SECRET'
        ${needle ? Prisma.sql`AND g."nameSearch" LIKE ${containsPattern(needle)}` : Prisma.empty}
        ${after ? Prisma.sql`AND (g."createdAt", g."id") < (${after.createdAt.toISOString().slice(0, -1)}::timestamp, ${after.id})` : Prisma.empty}
      ORDER BY g."createdAt" DESC, g."id" DESC
      LIMIT ${limit + 1}`);
    const { items, nextCursor } = cursorPage(hits, limit);
    const ids = items.map((r) => r.id);
    const rows = await this.prisma.socialGroup.findMany({
      where: { id: { in: ids } },
      include: groupInclude(userId),
    });
    return { items: await this.toDtos(pickInOrder(ids, rows)), nextCursor };
  }

  /** Nhóm đã vào, đang xin vào và được mời. */
  async mine(userId: string): Promise<{ items: SocialGroupDto[] }> {
    const rows = await this.prisma.socialGroup.findMany({
      where: { hiddenAt: null, members: { some: { userId, status: { not: 'BANNED' } } } },
      orderBy: NEWEST_FIRST,
      include: groupInclude(userId),
    });
    return { items: await this.toDtos(rows) };
  }

  /** Trưởng nhóm sửa thông tin. Nhóm riêng tư hoặc ẩn không đổi thành công khai được, vì bài cũ sẽ lộ. */
  async update(userId: string, groupId: string, input: unknown): Promise<SocialGroupDto> {
    const { group } = await this.access.requireLeader(userId, groupId);
    const { coverId, ...data } = parseInput(groupUpdateSchema, input ?? {});
    assertClean(data.name, data.description, data.rules);
    if (data.visibility === 'PUBLIC' && group.visibility !== 'PUBLIC')
      throw conflict('Nhóm riêng tư hoặc ẩn không đổi thành công khai được, vì mọi người sẽ đọc được bài cũ.');
    await this.prisma.$transaction(async (tx) => {
      if (coverId !== undefined && coverId !== group.cover?.id) await this.setCover(tx, userId, groupId, coverId);
      await tx.socialGroup.update({
        where: { id: groupId },
        data: { ...data, nameSearch: data.name === undefined ? undefined : toSearch(data.name) },
      });
    });
    return this.get(userId, groupId);
  }

  /** Mất hẳn: thành viên, bài, bình luận, ảnh đều bị xóa theo. Phải gõ lại đúng tên nhóm. */
  async disband(userId: string, groupId: string, confirmName: unknown): Promise<void> {
    const { group } = await this.access.requireLeader(userId, groupId);
    if (typeof confirmName !== 'string' || cleanGroupName(confirmName) !== cleanGroupName(group.name))
      throw invalid('Hãy gõ lại đúng tên nhóm để giải tán.');
    const files = await this.prisma.attachment.findMany({
      where: { OR: [{ coverGroupId: groupId }, { post: { groupId } }] },
      select: { storageKey: true },
    });
    // Điều kiện trưởng nhóm nằm ngay trong lệnh xóa: vừa chuyển quyền xong thì không giải tán được nữa.
    const gone = await this.prisma.socialGroup.deleteMany({
      where: { id: groupId, members: { some: { userId, role: 'LEADER' } } },
    });
    if (gone.count === 0) throw conflict('Bạn không còn là trưởng nhóm này.');
    await this.safety.audit(userId, 'group.disband', 'SocialGroup', groupId, { name: group.name });
    // Nhóm đã mất; tệp còn sót trong kho thì không ai mở được nữa, chỉ tốn chỗ.
    const removed = await Promise.allSettled(files.map((x) => this.storage.remove(x.storageKey)));
    for (const r of removed)
      if (r.status === 'rejected') this.log.warn(`Không xóa được tệp của nhóm đã giải tán: ${errorMessage(r.reason)}`);
  }

  private async setCover(tx: Prisma.TransactionClient, userId: string, groupId: string, coverId: string | null) {
    await tx.attachment.updateMany({ where: { coverGroupId: groupId }, data: { coverGroupId: null } });
    if (!coverId) return;
    const claimed = await tx.attachment.updateMany({
      where: { id: coverId, uploaderId: userId, mime: { in: PHOTO_MIMES }, ...UNUSED_ATTACHMENT },
      data: { coverGroupId: groupId },
    });
    if (claimed.count !== 1) throw invalid(IMAGE_INVALID);
  }

  private async toDtos(rows: GroupRow[]): Promise<SocialGroupDto[]> {
    const views = rows.map((r) => this.access.toView(r));
    const managed = views.filter((v) => v.isManager).map((v) => v.group.id);
    const [members, posts] = managed.length
      ? await Promise.all([
          this.prisma.socialGroupMember.groupBy({
            by: ['groupId'],
            where: { groupId: { in: managed }, status: 'REQUESTED' },
            _count: { _all: true },
          }),
          this.prisma.post.groupBy({
            by: ['groupId'],
            where: { groupId: { in: managed }, ...WAITING_POST },
            _count: { _all: true },
          }),
        ])
      : [[], []];
    const countOf = (list: { groupId: string | null; _count: { _all: number } }[], id: string) =>
      list.find((x) => x.groupId === id)?._count._all ?? 0;
    return views.map(({ group: g, membership, isMember, canViewContent }) => ({
      id: g.id,
      name: g.name,
      visibility: g.visibility,
      description: g.description,
      rules: g.rules,
      approvePosts: g.approvePosts,
      coverUrl: coverUrlOf(g),
      memberCount: g._count.members,
      myStatus: membership?.status ?? null,
      myRole: isMember ? (membership?.role ?? null) : null,
      myNotify: isMember ? (membership?.notify ?? null) : null,
      canViewContent,
      pendingMembers: countOf(members, g.id),
      pendingPosts: countOf(posts, g.id),
      createdAt: g.createdAt.toISOString(),
    }));
  }
}
