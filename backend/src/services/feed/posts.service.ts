import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  attachmentUrl,
  needsApproval,
  REACTION_KINDS,
  toSearch,
  type NewPostCountDto,
  type Page,
  type PostDto,
  type ReactionKind,
  type Topic,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import {
  postInclude,
  postSchema,
  toPostAuthor,
  topicSchema,
  type CreatePostInput,
  type ListFeedInput,
  type NewPostCountInput,
  type PostRow,
} from '../../models/feed.model';
import { toGroupRef } from '../../models/group.model';
import { pickInOrder, unique } from '../../utils/collections';
import { conflict, errorMessage, forbidden, invalid, notFound } from '../../utils/errors';
import {
  clampLimit,
  cursorPage,
  NEWEST_FIRST,
  newerThan,
  olderThanCursor,
  paginate,
  type PageOptions,
} from '../../utils/pagination';
import { assertClean, containsPattern, excerpt } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { AttachmentsService } from '../chat/attachments.service';
import { GroupAccessService } from '../groups/group-access.service';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProfilesService } from '../users/profiles.service';
import { UsersService } from '../users/users.service';

const NEW_POSTS_MAX = 100;

/** Bài thường, hoặc bài của nhóm mà người này đang là thành viên. */
const inGroup = (r: PostRow): boolean => !r.group || r.group.members.length > 0;
const canInteract = (r: PostRow): boolean => !r.pendingAt && inGroup(r);
const isGroupManager = (r: PostRow): boolean => !!r.group?.members.some((m) => m.role !== 'MEMBER');

/** Tác giả sửa bài này thì bản sửa có phải chờ không; bài còn chờ lần đầu thì sửa thẳng. `r` đọc theo người xem là tác giả. */
const editNeedsApproval = (r: PostRow): boolean =>
  !r.pendingAt && !!r.group && needsApproval(r.group.approvePosts, r.group.members[0]?.role);

/** Bài viết trên bảng tin. "Xóa" và "ẩn" đều là ẩn mềm: ghi hiddenAt, không xóa dòng. */
@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly profiles: ProfilesService,
    private readonly attachments: AttachmentsService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    private readonly access: GroupAccessService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `group`: chỉ GroupPostsService truyền, sau khi đã kiểm tra thành viên; `pending` là bài phải chờ duyệt. */
  async createPost(
    authorId: string,
    input: CreatePostInput,
    group?: { groupId: string; pending: boolean },
  ): Promise<PostDto> {
    await this.safety.assertNotRestricted(authorId, 'POST');
    const pageId = input.pageId || null;
    if (pageId) await this.assertPageAdmin(authorId, pageId);
    const { topic, body, departmentId = null, imageIds = [] } = parseInput(postSchema, input);
    assertClean(body);
    if (unique(imageIds).length !== imageIds.length) throw invalid('Ảnh đính kèm bị lặp.');
    if (departmentId && !(await this.users.departmentExists(departmentId))) throw invalid('Khoa không tồn tại.');
    await this.attachments.assertPhotos(authorId, imageIds);

    const id = await this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: {
          authorId,
          pageId,
          topic,
          body,
          departmentId,
          groupId: group?.groupId,
          pendingAt: group?.pending ? this.clock.now() : null,
        },
      });
      await this.attachments.claimPhotos(tx, authorId, imageIds, { postId: post.id });
      return post.id;
    });
    return this.getPost(authorId, id);
  }

  /**
   * Tác giả sửa nội dung (và chủ đề nếu gửi kèm) bài của mình; ghi editedAt để người đọc biết bài đã sửa.
   * Bài trong nhóm chỉ sửa được khi còn là thành viên. Bài đã lên trong nhóm phải duyệt thì chỉ cất bản sửa chờ duyệt, bài
   * đang đăng giữ nguyên.
   */
  async updatePost(authorId: string, postId: string, input: { body?: unknown; topic?: unknown }): Promise<PostDto> {
    const post = await this.requireVisible(authorId, postId);
    if (post.authorId !== authorId) throw forbidden('Bạn chỉ sửa được bài viết của mình.');
    await this.safety.assertNotRestricted(authorId, 'POST');
    const next = parseInput(postSchema.pick({ topic: true, body: true }), {
      topic: input.topic ?? post.topic,
      body: input.body,
    });
    assertClean(next.body);
    const newlyWaiting = await this.prisma.$transaction(async (tx) => {
      // Lệnh cấm, mời ra khóa dòng của nhóm: chờ xong rồi mới đọc, để người vừa bị cấm không kịp sửa.
      await tx.$executeRaw`SELECT 1 FROM "SocialGroup" WHERE "id" = ${post.groupId} FOR SHARE`;
      // Khóa dòng của bài rồi mới đọc: trưởng nhóm duyệt đúng lúc này thì bản chưa ai xem không được lên theo.
      await tx.$executeRaw`SELECT 1 FROM "Post" WHERE "id" = ${postId} FOR UPDATE`;
      const now = await tx.post.findFirst({ where: { id: postId, hiddenAt: null }, include: postInclude(authorId) });
      if (!now) throw notFound('Bài viết này không còn nữa.');
      if (!inGroup(now)) throw forbidden('Bạn không còn là thành viên của nhóm nên không sửa được bài này.');
      const changed = next.topic !== now.topic || next.body !== now.body;
      const waits = changed && editNeedsApproval(now);
      await tx.post.update({
        where: { id: postId },
        data: waits
          ? { editTopic: next.topic, editBody: next.body }
          : { editTopic: null, editBody: null, ...(changed && { ...next, editedAt: this.clock.now() }) },
      });
      return waits && now.editBody === null;
    });
    if (newlyWaiting && post.group)
      await this.notifyReviewers(
        authorId,
        post.group,
        next.body,
        (name, group) => `${name} sửa bài, chờ duyệt lại trong ${group}`,
      );
    return this.getPost(authorId, postId);
  }

  /** Báo trưởng và phó nhóm có bài hoặc bản sửa cần duyệt. Bài đã lưu xong nên lỗi ở đây chỉ ghi log. */
  async notifyReviewers(
    authorId: string,
    group: { id: string; name: string },
    body: string,
    title: (author: string, group: string) => string,
  ): Promise<void> {
    try {
      const managers = await this.prisma.socialGroupMember.findMany({
        where: { groupId: group.id, status: 'ACTIVE', role: { in: ['LEADER', 'DEPUTY'] } },
        select: { userId: true },
      });
      const author = (await this.users.findById(authorId))?.name ?? 'Một người';
      await this.notifications.notify(
        managers.map((m) => m.userId),
        'group.post_pending',
        { title: title(author, group.name), body: excerpt(body), url: `/groups/${group.id}?tab=manage` },
        { groupId: group.id },
      );
    } catch (e) {
      this.logger.error(`Không báo được bài chờ duyệt: ${errorMessage(e)}`);
    }
  }

  /**
   * Tác giả xóa bài của mình (kể cả bài trong nhóm đã rời); trưởng và phó nhóm xóa bài trong nhóm; kiểm duyệt viên và
   * quản trị xóa được mọi bài mình xem được (có ghi nhật ký).
   */
  async deletePost(actorId: string, postId: string): Promise<void> {
    const own = await this.prisma.post.count({ where: { id: postId, hiddenAt: null, authorId: actorId } });
    const byStaff = own === 0 && (await this.assertCanRemove(actorId, postId));
    await this.prisma.post.updateMany({ where: { id: postId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'post.hide', 'Post', postId, { via: 'delete' });
  }

  /** Một bài (mở từ thông báo hoặc liên kết). Bài đã ẩn/xóa thì 404. */
  async getPost(viewerId: string, postId: string): Promise<PostDto> {
    const row = await this.prisma.post.findFirst({
      where: { id: postId, AND: this.access.openablePosts(viewerId) },
      include: postInclude(viewerId),
    });
    if (!row) throw notFound('Bài viết này không còn nữa.');
    return (await this.toDtos(viewerId, [row]))[0];
  }

  async listFeed(viewerId: string, { topic, departmentId, pageId, ...page }: ListFeedInput): Promise<Page<PostDto>> {
    const where: Prisma.PostWhereInput = {
      topic: topic === undefined ? undefined : parseInput(topicSchema, topic),
      departmentId: departmentId || undefined,
      pageId: pageId || undefined,
    };
    return this.listPosts(viewerId, { AND: [where, this.access.feedPosts(viewerId)] }, page);
  }

  /** Số bài mới hơn bài `after` (kể cả khi bài đó vừa bị ẩn), để báo "Có N bài viết mới"; đếm tối đa NEW_POSTS_MAX. */
  async countNewPosts(viewerId: string, { after, topic }: NewPostCountInput): Promise<NewPostCountDto> {
    const top = after
      ? await this.prisma.post.findUnique({ where: { id: after }, select: { createdAt: true, id: true } })
      : null;
    const count = await this.prisma.post.count({
      where: {
        topic: topic === undefined ? undefined : parseInput(topicSchema, topic),
        AND: [this.access.feedPosts(viewerId), top ? newerThan(top) : {}],
      },
      take: NEW_POSTS_MAX,
    });
    return { count };
  }

  /** Bài của một người trên trang cá nhân (không gồm bài thay mặt trang và bài trong hội nhóm). Cùng quy tắc xem hồ sơ: chặn → 404, chính sách → 403. */
  async listUserPosts(viewerId: string, userId: string, page: PageOptions = {}): Promise<Page<PostDto>> {
    await this.profiles.getProfile(viewerId, userId);
    return this.listPosts(viewerId, { authorId: userId, pageId: null, groupId: null }, page);
  }

  /** Tìm bài theo nội dung, không dấu, không phân biệt hoa thường; mới nhất trước. `cursor` = id bài cuối trang trước. */
  async searchPosts(viewerId: string, q: string, opts: PageOptions = {}): Promise<Page<PostDto>> {
    const needle = toSearch(q);
    if (!needle) return { items: [], nextCursor: null };
    const limit = clampLimit(opts.limit);
    const cursor = opts.cursor
      ? Prisma.sql`AND (p."createdAt", p."id") < (SELECT c."createdAt", c."id" FROM "Post" c WHERE c."id" = ${opts.cursor})`
      : Prisma.empty;
    const hits = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT p."id" FROM "Post" p
      WHERE ${this.access.readablePostsSql(viewerId)} AND replace(unaccent(lower(p."body")), 'đ', 'd') LIKE ${containsPattern(needle)} ${cursor}
      ORDER BY p."createdAt" DESC, p."id" DESC
      LIMIT ${limit + 1}`);
    const page = paginate(hits, limit, (r) => r.id);
    const ids = page.items.map((r) => r.id);
    const rows = await this.prisma.post.findMany({ where: { id: { in: ids } }, include: postInclude(viewerId) });
    return { items: await this.toDtos(viewerId, pickInOrder(ids, rows)), nextCursor: page.nextCursor };
  }

  /** Bài chưa ẩn mà người này xem được; không thì 404. */
  async requireVisible(viewerId: string, postId: string) {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, AND: this.access.openablePosts(viewerId) },
      include: postInclude(viewerId),
    });
    if (!post) throw notFound('Không tìm thấy bài viết này.');
    return post;
  }

  /** Như `requireVisible`, và người này được bình luận, thả cảm xúc: bài trong nhóm thì phải là thành viên, bài đã lên. */
  async requireInteractive(viewerId: string, postId: string) {
    const post = await this.requireVisible(viewerId, postId);
    if (post.pendingAt) throw conflict('Bài viết đang chờ duyệt.');
    if (!canInteract(post)) throw forbidden('Hãy vào nhóm để bình luận và bày tỏ cảm xúc.');
    return post;
  }

  /**
   * Báo tác giả bài khi có người khác tương tác. `once`: mỗi người chỉ báo một lần cho mỗi bài
   * (bỏ thích rồi thích lại không báo lại). Lỗi gửi thông báo không làm hỏng thao tác chính.
   */
  async notifyAuthor(
    actorId: string,
    postId: string,
    type: string,
    opts: { title: (name: string) => string; body?: string; once?: boolean },
  ): Promise<void> {
    try {
      const post = await this.prisma.post.findUnique({
        where: { id: postId },
        select: { authorId: true, body: true, groupId: true },
      });
      if (!post || post.authorId === actorId) return;
      // Đã rời nhóm thì không được biết chuyện trong nhóm qua thông báo.
      if (!(await this.access.canSeePost(post.authorId, postId))) return;
      if (opts.once && (await this.wasNotified(post.authorId, type, postId, actorId))) return;
      const actor = await this.users.findById(actorId);
      await this.notifications.notify(
        [post.authorId],
        type,
        {
          title: opts.title(actor?.name ?? 'Một người'),
          body: opts.body ?? excerpt(post.body),
          url: `/?post=${postId}`,
          postId,
          actorId,
        },
        { groupId: post.groupId ?? undefined, actorId },
      );
    } catch {
      // Thông báo là phụ: không chặn thích/bình luận.
    }
  }

  /** Tối đa 3 loại cảm xúc nhiều nhất của mỗi bài; bằng nhau thì theo thứ tự REACTION_KINDS. */
  async topReactions(postIds: string[]): Promise<Map<string, ReactionKind[]>> {
    const groups = await this.prisma.reaction.groupBy({
      by: ['postId', 'kind'],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    });
    const order = (kind: string) => REACTION_KINDS.indexOf(kind as ReactionKind);
    groups.sort((a, b) => b._count._all - a._count._all || order(a.kind) - order(b.kind));
    const topOf = (id: string) => groups.filter((g) => g.postId === id).slice(0, 3);
    return new Map(postIds.map((id) => [id, topOf(id).map((g) => g.kind as ReactionKind)]));
  }

  /** Người không phải tác giả có được xóa bài không; trả true nếu xóa với tư cách kiểm duyệt (người gọi ghi nhật ký). */
  private async assertCanRemove(actorId: string, postId: string): Promise<boolean> {
    const post = await this.requireVisible(actorId, postId);
    if (isGroupManager(post)) return false;
    return this.users.actsAsStaff(actorId, post.authorId, 'Bạn chỉ xóa được bài viết của mình.');
  }

  private async assertPageAdmin(userId: string, pageId: string): Promise<void> {
    if ((await this.prisma.pageAdmin.count({ where: { pageId, userId } })) === 0)
      throw forbidden('Chỉ quản trị trang mới đăng bài cho trang');
  }

  private async wasNotified(userId: string, type: string, postId: string, actorId: string): Promise<boolean> {
    const count = await this.prisma.notification.count({
      where: {
        userId,
        type,
        AND: [{ payload: { path: ['postId'], equals: postId } }, { payload: { path: ['actorId'], equals: actorId } }],
      },
    });
    return count > 0;
  }

  /** Các bài chưa ẩn khớp `where`, mới nhất trước. Không tự kiểm quyền: người gọi phải lọc bài người này xem được. */
  async listPosts(viewerId: string, where: Prisma.PostWhereInput, page: PageOptions = {}): Promise<Page<PostDto>> {
    const limit = clampLimit(page.limit);
    const rows = await this.prisma.post.findMany({
      where: { hiddenAt: null, AND: [where, olderThanCursor(page.cursor)] },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: postInclude(viewerId),
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await this.toDtos(viewerId, items), nextCursor };
  }

  /** Số bình luận người này thấy được, khớp với danh sách mở ra. Đếm riêng vì `_count` của Prisma gộp cả bảng Comment. */
  private async countComments(viewerId: string, postIds: string[]): Promise<Map<string, number>> {
    const groups = await this.prisma.comment.groupBy({
      by: ['postId'],
      where: { postId: { in: postIds }, AND: this.access.visibleComments(viewerId) },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.postId, g._count._all]));
  }

  private async toDtos(viewerId: string, rows: PostRow[]): Promise<PostDto[]> {
    const ids = rows.map((r) => r.id);
    const [authors, top, comments, blocked] = await Promise.all([
      this.users.mapByIds(rows.map((r) => r.authorId)),
      this.topReactions(ids),
      this.countComments(viewerId, ids),
      rows.some((r) => r.page) ? this.safety.blockedWith(viewerId) : [],
    ]);
    return rows.map((r) => ({
      id: r.id,
      ...toPostAuthor(authors, r, blocked),
      topic: r.topic as Topic,
      page: r.page,
      group: r.group && toGroupRef(r.group),
      departmentId: r.departmentId,
      body: r.body,
      images: r.images.map((i) => ({ id: i.id, url: attachmentUrl(i.id), width: i.width, height: i.height })),
      reactionCount: r._count.reactions,
      commentCount: comments.get(r.id) ?? 0,
      reactedByMe: r.reactions.length > 0,
      myReaction: (r.reactions[0]?.kind as ReactionKind | undefined) ?? null,
      topReactions: top.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
      pinnedAt: r.pinnedAt?.toISOString() ?? null,
      pending: r.pendingAt !== null,
      pendingEdit:
        r.editBody !== null && this.access.canSeePendingEdit(viewerId, r)
          ? { topic: r.editTopic as Topic, body: r.editBody }
          : null,
      editNeedsApproval: r.authorId === viewerId && editNeedsApproval(r),
      canInteract: canInteract(r),
      canModerate: isGroupManager(r),
    }));
  }
}
