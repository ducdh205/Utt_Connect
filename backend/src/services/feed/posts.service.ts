import { Inject, Injectable } from '@nestjs/common';
import {
  attachmentUrl,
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
  toAuthor,
  topicSchema,
  type CreatePostInput,
  type ListFeedInput,
  type NewPostCountInput,
  type PostRow,
} from '../../models/feed.model';
import { pickInOrder, unique } from '../../utils/collections';
import { forbidden, invalid, notFound } from '../../utils/errors';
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
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProfilesService } from '../users/profiles.service';
import { UsersService } from '../users/users.service';

const NEW_POSTS_MAX = 100;

/** Bài viết trên bảng tin. "Xóa" và "ẩn" đều là ẩn mềm: ghi hiddenAt, không xóa dòng. */
@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly profiles: ProfilesService,
    private readonly attachments: AttachmentsService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async createPost(authorId: string, input: CreatePostInput): Promise<PostDto> {
    await this.safety.assertNotRestricted(authorId, 'POST');
    const pageId = input.pageId || null;
    if (pageId) await this.assertPageAdmin(authorId, pageId);
    const { topic, body, departmentId = null, imageIds = [] } = parseInput(postSchema, input);
    assertClean(body);
    if (unique(imageIds).length !== imageIds.length) throw invalid('Ảnh đính kèm bị lặp.');
    if (departmentId && !(await this.users.departmentExists(departmentId))) throw invalid('Khoa không tồn tại.');
    await this.attachments.assertPhotos(authorId, imageIds);

    const id = await this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({ data: { authorId, pageId, topic, body, departmentId } });
      await this.attachments.claimPhotos(tx, authorId, imageIds, { postId: post.id });
      return post.id;
    });
    return this.getPost(authorId, id);
  }

  /** Tác giả sửa nội dung (và chủ đề nếu gửi kèm) bài của mình; ghi editedAt để người đọc biết bài đã sửa. */
  async updatePost(authorId: string, postId: string, input: { body?: unknown; topic?: unknown }): Promise<PostDto> {
    const post = await this.requireVisible(postId);
    if (post.authorId !== authorId) throw forbidden('Bạn chỉ sửa được bài viết của mình.');
    await this.safety.assertNotRestricted(authorId, 'POST');
    const data = parseInput(postSchema.pick({ topic: true, body: true }), {
      topic: input.topic ?? post.topic,
      body: input.body,
    });
    assertClean(data.body);
    await this.prisma.post.update({ where: { id: postId }, data: { ...data, editedAt: this.clock.now() } });
    return this.getPost(authorId, postId);
  }

  /** Tác giả xóa bài của mình; kiểm duyệt viên và quản trị xóa được mọi bài (có ghi nhật ký). */
  async deletePost(actorId: string, postId: string): Promise<void> {
    const post = await this.requireVisible(postId);
    const byStaff = await this.users.actsAsStaff(actorId, post.authorId, 'Bạn chỉ xóa được bài viết của mình.');
    await this.prisma.post.updateMany({ where: { id: postId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'post.hide', 'Post', postId, { via: 'delete' });
  }

  /** Một bài (mở từ thông báo hoặc liên kết). Bài đã ẩn/xóa thì 404. */
  async getPost(viewerId: string, postId: string): Promise<PostDto> {
    const row = await this.prisma.post.findFirst({
      where: { id: postId, hiddenAt: null },
      include: postInclude(viewerId),
    });
    if (!row) throw notFound('Bài viết này không còn nữa.');
    return (await this.toDtos([row]))[0];
  }

  async listFeed(viewerId: string, { topic, departmentId, pageId, ...page }: ListFeedInput): Promise<Page<PostDto>> {
    const where: Prisma.PostWhereInput = {
      topic: topic === undefined ? undefined : parseInput(topicSchema, topic),
      departmentId: departmentId || undefined,
      pageId: pageId || undefined,
    };
    return this.listPosts(viewerId, where, page);
  }

  /** Số bài mới hơn bài `after` (kể cả khi bài đó vừa bị ẩn), để báo "Có N bài viết mới"; đếm tối đa NEW_POSTS_MAX. */
  async countNewPosts({ after, topic }: NewPostCountInput): Promise<NewPostCountDto> {
    const top = after
      ? await this.prisma.post.findUnique({ where: { id: after }, select: { createdAt: true, id: true } })
      : null;
    const count = await this.prisma.post.count({
      where: {
        hiddenAt: null,
        topic: topic === undefined ? undefined : parseInput(topicSchema, topic),
        AND: top ? newerThan(top) : {},
      },
      take: NEW_POSTS_MAX,
    });
    return { count };
  }

  /** Bài của một người trên trang cá nhân (không gồm bài thay mặt trang). Cùng quy tắc xem hồ sơ: chặn → 404, chính sách → 403. */
  async listUserPosts(viewerId: string, userId: string, page: PageOptions = {}): Promise<Page<PostDto>> {
    await this.profiles.getProfile(viewerId, userId);
    return this.listPosts(viewerId, { authorId: userId, pageId: null }, page);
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
      WHERE p."hiddenAt" IS NULL AND replace(unaccent(lower(p."body")), 'đ', 'd') LIKE ${containsPattern(needle)} ${cursor}
      ORDER BY p."createdAt" DESC, p."id" DESC
      LIMIT ${limit + 1}`);
    const page = paginate(hits, limit, (r) => r.id);
    const ids = page.items.map((r) => r.id);
    const rows = await this.prisma.post.findMany({ where: { id: { in: ids } }, include: postInclude(viewerId) });
    return { items: await this.toDtos(pickInOrder(ids, rows)), nextCursor: page.nextCursor };
  }

  /** Bài chưa ẩn; không có thì 404. */
  async requireVisible(postId: string) {
    const post = await this.prisma.post.findFirst({ where: { id: postId, hiddenAt: null } });
    if (!post) throw notFound('Không tìm thấy bài viết này.');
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
      const post = await this.prisma.post.findUnique({ where: { id: postId }, select: { authorId: true, body: true } });
      if (!post || post.authorId === actorId) return;
      if (opts.once && (await this.wasNotified(post.authorId, type, postId, actorId))) return;
      const actor = await this.users.findById(actorId);
      await this.notifications.notify([post.authorId], type, {
        title: opts.title(actor?.name ?? 'Một người'),
        body: opts.body ?? excerpt(post.body),
        url: `/?post=${postId}`,
        postId,
        actorId,
      });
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

  /** Các bài chưa ẩn khớp `where`, mới nhất trước. */
  private async listPosts(viewerId: string, where: Prisma.PostWhereInput, page: PageOptions): Promise<Page<PostDto>> {
    const limit = clampLimit(page.limit);
    const rows = await this.prisma.post.findMany({
      where: { ...where, hiddenAt: null, AND: olderThanCursor(page.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: postInclude(viewerId),
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await this.toDtos(items), nextCursor };
  }

  private async toDtos(rows: PostRow[]): Promise<PostDto[]> {
    const [authors, top] = await Promise.all([
      this.users.mapByIds(rows.map((r) => r.authorId)),
      this.topReactions(rows.map((r) => r.id)),
    ]);
    return rows.map((r) => ({
      id: r.id,
      author: toAuthor(authors, r.authorId),
      topic: r.topic as Topic,
      page: r.page,
      departmentId: r.departmentId,
      body: r.body,
      images: r.images.map((i) => ({ id: i.id, url: attachmentUrl(i.id), width: i.width, height: i.height })),
      reactionCount: r._count.reactions,
      commentCount: r._count.comments,
      reactedByMe: r.reactions.length > 0,
      myReaction: (r.reactions[0]?.kind as ReactionKind | undefined) ?? null,
      topReactions: top.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
    }));
  }
}
