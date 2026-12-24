import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { Prisma, type GroupRole, type SocialGroupMember } from '../../generated/prisma/client';
import { notBlockedSql, notBlockedWith } from '../../models/block.model';
import { groupInclude, type GroupRow } from '../../models/group.model';
import { forbidden, notFound } from '../../utils/errors';

const GROUP_NOT_FOUND = 'Không tìm thấy nhóm này.';

/** Nhóm nhìn từ phía một người. */
export interface GroupView {
  group: GroupRow;
  /** Dòng thành viên của người xem (kể cả đang xin vào, được mời, bị cấm); null là người ngoài. */
  membership: SocialGroupMember | null;
  isMember: boolean;
  /** Trưởng hoặc phó nhóm. */
  isManager: boolean;
  isLeader: boolean;
  /** Xem được bài, ảnh và danh sách thành viên. */
  canViewContent: boolean;
}

type Db = Prisma.TransactionClient | PrismaService;

const MANAGERS = ['LEADER', 'DEPUTY'] as const;

/** Nơi duy nhất trả lời "ai xem được nhóm này, bài này, bình luận này". Mọi khối khác hỏi ở đây, không tự viết điều kiện. */
@Injectable()
export class GroupAccessService {
  constructor(private readonly prisma: PrismaService) {}

  toView(group: GroupRow): GroupView {
    const membership = group.members[0] ?? null;
    const isMember = membership?.status === 'ACTIVE';
    return {
      group,
      membership,
      isMember,
      isManager: isMember && membership.role !== 'MEMBER',
      isLeader: isMember && membership.role === 'LEADER',
      canViewContent: isMember || group.visibility === 'PUBLIC',
    };
  }

  /** Nhóm bị kiểm duyệt ẩn, hoặc nhóm Ẩn mà người xem không dính dáng gì: coi như không tồn tại. */
  async findGroup(viewerId: string, groupId: string, db: Db = this.prisma): Promise<GroupView | null> {
    const row = await db.socialGroup.findFirst({
      where: { id: groupId, ...this.listable(viewerId) },
      include: groupInclude(viewerId),
    });
    return row && this.toView(row);
  }

  /** Điều kiện: nhóm mà người này được biết là có (REQUESTED: xin vào từ trước khi nhóm chuyển thành Ẩn). */
  listable(viewerId: string): Prisma.SocialGroupWhereInput {
    return {
      hiddenAt: null,
      OR: [
        { visibility: { not: 'SECRET' } },
        { members: { some: { userId: viewerId, status: { in: ['ACTIVE', 'INVITED', 'REQUESTED'] } } } },
      ],
    };
  }

  async requireGroup(viewerId: string, groupId: string, db: Db = this.prisma): Promise<GroupView> {
    const view = await this.findGroup(viewerId, groupId, db);
    if (!view) throw notFound(GROUP_NOT_FOUND);
    return view;
  }

  async requireContent(viewerId: string, groupId: string): Promise<GroupView> {
    const view = await this.requireGroup(viewerId, groupId);
    if (!view.canViewContent) throw forbidden('Bạn cần vào nhóm để xem nội dung này.');
    return view;
  }

  assertMember(view: GroupView): GroupView {
    if (!view.isMember) throw forbidden('Bạn cần là thành viên của nhóm.');
    return view;
  }

  assertManager(view: GroupView): GroupView {
    if (!view.isManager) throw forbidden('Chỉ trưởng nhóm hoặc phó nhóm mới làm được việc này.');
    return view;
  }

  assertLeader(view: GroupView): GroupView {
    if (!view.isLeader) throw forbidden('Chỉ trưởng nhóm mới làm được việc này.');
    return view;
  }

  async requireMember(userId: string, groupId: string): Promise<GroupView> {
    return this.assertMember(await this.requireGroup(userId, groupId));
  }

  async requireManager(userId: string, groupId: string): Promise<GroupView> {
    return this.assertManager(await this.requireGroup(userId, groupId));
  }

  async requireLeader(userId: string, groupId: string): Promise<GroupView> {
    return this.assertLeader(await this.requireGroup(userId, groupId));
  }

  // ---------- bài viết ----------

  /** Bài trên bảng tin của một người: bài thường và bài của nhóm mình đang ở, trừ bài của người chặn nhau với mình. */
  feedPosts(viewerId: string): Prisma.PostWhereInput {
    return {
      hiddenAt: null,
      pendingAt: null,
      OR: [{ groupId: null }, { group: { hiddenAt: null, ...this.joinedBy(viewerId) } }],
      AND: this.notFromBlocked(viewerId),
    };
  }

  /** Bài một người đọc được khi đã lên: như bảng tin, thêm bài của mọi nhóm công khai. */
  readablePosts(viewerId: string): Prisma.PostWhereInput {
    return {
      hiddenAt: null,
      pendingAt: null,
      OR: [{ groupId: null }, { group: this.openTo(viewerId) }],
      AND: this.notFromBlocked(viewerId),
    };
  }

  /** `readablePosts` viết bằng SQL, cho truy vấn tìm kiếm trên bảng "Post" đặt tên là p. Sửa một chỗ thì sửa cả hai. */
  readablePostsSql(viewerId: string): Prisma.Sql {
    return Prisma.sql`p."hiddenAt" IS NULL AND p."pendingAt" IS NULL AND (p."groupId" IS NULL OR EXISTS (
      SELECT 1 FROM "SocialGroup" g WHERE g."id" = p."groupId" AND g."hiddenAt" IS NULL AND (
        g."visibility" = 'PUBLIC' OR EXISTS (
          SELECT 1 FROM "SocialGroupMember" m
          WHERE m."groupId" = g."id" AND m."userId" = ${viewerId} AND m."status" = 'ACTIVE'))))
      AND (p."pageId" IS NOT NULL OR ${notBlockedSql(viewerId, Prisma.sql`p."authorId"`)})`;
  }

  /**
   * Bài mở thẳng được: như `readablePosts`, thêm bài đang ghim (thường là nội quy) dù người viết chặn nhau với mình, bài
   * đang chờ duyệt của chính mình, và mọi bài của nhóm mình quản lý.
   */
  openablePosts(viewerId: string): Prisma.PostWhereInput {
    return {
      hiddenAt: null,
      OR: [
        this.readablePosts(viewerId),
        { pinnedAt: { not: null }, pendingAt: null, group: this.openTo(viewerId) },
        { authorId: viewerId, group: { hiddenAt: null, ...this.joinedBy(viewerId) } },
        { group: { hiddenAt: null, ...this.managedBy(viewerId) } },
      ],
    };
  }

  /** Bài đã lên trong trang của một nhóm người này xem được nội dung. */
  groupPosts(viewerId: string, { group, isManager }: GroupView): Prisma.PostWhereInput {
    return {
      groupId: group.id,
      hiddenAt: null,
      pendingAt: null,
      ...(!isManager && { OR: [{ pinnedAt: { not: null } }, this.notFromBlocked(viewerId)] }),
    };
  }

  /** Bình luận một người thấy dưới bài mình mở được: trừ của người chặn nhau với mình, trừ khi mình quản lý nhóm đó. */
  visibleComments(viewerId: string): Prisma.CommentWhereInput {
    return {
      hiddenAt: null,
      OR: [{ author: notBlockedWith(viewerId) }, { post: { group: this.managedBy(viewerId) } }],
    };
  }

  /** Bản sửa đang chờ duyệt: chỉ người viết và trưởng, phó nhóm được biết. */
  canSeePendingEdit(
    viewerId: string,
    post: { authorId: string; group: { members: { role: GroupRole }[] } | null },
  ): boolean {
    return post.authorId === viewerId || !!post.group?.members.some((m) => m.role !== 'MEMBER');
  }

  async canSeePost(viewerId: string, postId: string): Promise<boolean> {
    return (await this.prisma.post.count({ where: { id: postId, AND: this.openablePosts(viewerId) } })) > 0;
  }

  async canSeeComment(viewerId: string, commentId: string): Promise<boolean> {
    const where = { id: commentId, post: this.openablePosts(viewerId), AND: this.visibleComments(viewerId) };
    return (await this.prisma.comment.count({ where })) > 0;
  }

  /** Bài của trang là lời của trang, nên vẫn hiện dù người đăng chặn nhau với người xem. */
  private notFromBlocked(viewerId: string): Prisma.PostWhereInput {
    return { OR: [{ pageId: { not: null } }, { author: notBlockedWith(viewerId) }] };
  }

  /** Nhóm mà người này đọc được bài đã lên. */
  private openTo(userId: string): Prisma.SocialGroupWhereInput {
    return { hiddenAt: null, OR: [{ visibility: 'PUBLIC' }, this.joinedBy(userId)] };
  }

  private joinedBy(userId: string): Prisma.SocialGroupWhereInput {
    return { members: { some: { userId, status: 'ACTIVE' } } };
  }

  private managedBy(userId: string): Prisma.SocialGroupWhereInput {
    return { members: { some: { userId, status: 'ACTIVE', role: { in: [...MANAGERS] } } } };
  }
}
