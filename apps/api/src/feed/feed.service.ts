import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  COMMENT_BODY_MAX,
  POST_BODY_MAX,
  POST_IMAGES_MAX,
  REACTION_EMOJI,
  REACTION_KINDS,
  TOPICS,
  attachmentUrl,
  toSearch,
  type CommentDto,
  type Page,
  type PostAuthorDto,
  type PageRefDto,
  type PostDto,
  type ReactionDto,
  type ReactionKind,
  type Topic,
} from '@utt/shared';
import { z } from 'zod';
import { AttachmentsService } from '../chat/attachments.service';
import type { PostAccess } from '../chat/post-access';
import { AUDIT, type AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { escapeLike } from '../common/sql';
import { assertClean, excerpt } from '../common/text';
import { NotificationsService } from '../notifications/notifications.service';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import { parseInput } from '../common/validation';
import { Prisma } from '../generated/prisma/client';
import { SafetyService } from '../moderation/safety.service';
import { UsersService, avatarUrlOf } from '../users/users.service';

export const FEED_DEFAULT_LIMIT = 20;
export const FEED_MAX_LIMIT = 50;

export interface CreatePostInput {
  body: unknown;
  topic: unknown;
  departmentId?: string | null;
  pageId?: string | null;
  imageIds?: unknown;
}

interface ListFeedInput {
  cursor?: string;
  departmentId?: string;
  topic?: string;
  pageId?: string;
  limit?: number;
}

const postSchema = z.object({
  topic: z.enum(TOPICS, { error: 'Chủ đề không hợp lệ.' }),
  body: z
    .string({ error: 'Nội dung bài viết không hợp lệ.' })
    .trim()
    .min(1, 'Nội dung bài viết không được để trống.')
    .max(POST_BODY_MAX, `Nội dung bài viết tối đa ${POST_BODY_MAX} ký tự.`),
  departmentId: z.string().min(1).nullish(),
  imageIds: z
    .array(z.string().min(1, 'Ảnh đính kèm không hợp lệ.'), { error: 'Ảnh đính kèm không hợp lệ.' })
    .max(POST_IMAGES_MAX, `Mỗi bài tối đa ${POST_IMAGES_MAX} ảnh.`)
    .optional(),
});
const commentSchema = z.object({
  body: z
    .string({ error: 'Nội dung bình luận không hợp lệ.' })
    .trim()
    .min(1, 'Bình luận không được để trống.')
    .max(COMMENT_BODY_MAX, `Bình luận tối đa ${COMMENT_BODY_MAX} ký tự.`),
});

/** Cursor đục: base64url của `createdAt|id` (createdAt dạng ISO UTC). */
export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): { createdAt: Date; id: string } {
  const bad = () => new AppError(422, 'VALIDATION', 'Con trỏ phân trang không hợp lệ.');
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-zA-Z-]{1,64})$/.exec(text);
  if (!m) throw bad();
  const createdAt = new Date(m[1]);
  if (Number.isNaN(createdAt.getTime())) throw bad();
  return { createdAt, id: m[2] };
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return FEED_DEFAULT_LIMIT;
  return Math.min(FEED_MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

const postInclude = (userId: string) =>
  ({
    page: { select: { id: true, name: true, kind: true } },
    images: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } },
    reactions: { where: { userId }, select: { kind: true }, take: 1 },
    _count: { select: { reactions: true, comments: { where: { hiddenAt: null } } } },
  }) satisfies Prisma.PostInclude;

type PostRow = Prisma.PostGetPayload<{ include: ReturnType<typeof postInclude> }>;

@Injectable()
export class FeedService implements PostAccess, OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly attachments: AttachmentsService,
    private readonly safety: SafetyService,
    @Inject(AUDIT) private readonly audit: AuditPort,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.attachments.registerPostAccess(this);
  }

  /** Đăng cho trang: chỉ quản trị trang (PageAdmin do ADMIN gán). */
  async assertCanPostAsPage(userId: string, pageId: string): Promise<void> {
    const ok = (await this.prisma.pageAdmin.count({ where: { pageId, userId } })) > 0;
    if (!ok) throw new AppError(403, 'FORBIDDEN', 'Chỉ quản trị trang mới đăng bài cho trang');
  }

  async isPostVisible(postId: string): Promise<boolean> {
    return (await this.prisma.post.count({ where: { id: postId, hiddenAt: null } })) > 0;
  }

  async createPost(authorId: string, input: CreatePostInput): Promise<PostDto> {
    await this.safety.assertNotRestricted(authorId, 'POST');
    if (input.pageId) await this.assertCanPostAsPage(authorId, input.pageId);
    const data = parseInput(postSchema, { topic: input.topic, body: input.body, departmentId: input.departmentId, imageIds: input.imageIds });
    assertClean(data.body);
    const imageIds = [...new Set(data.imageIds ?? [])];
    if (imageIds.length !== (data.imageIds ?? []).length) throw new AppError(422, 'VALIDATION', 'Ảnh đính kèm bị lặp.');
    if (data.departmentId && !(await this.users.departmentExists(data.departmentId))) {
      throw new AppError(422, 'VALIDATION', 'Khoa không tồn tại.');
    }
    await this.attachments.assertPostImages(authorId, imageIds);
    const id = await this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: { authorId, pageId: input.pageId || null, topic: data.topic, body: data.body, departmentId: data.departmentId ?? null },
      });
      await this.attachments.claimForPost(tx, authorId, post.id, imageIds);
      return post.id;
    });
    const row = await this.prisma.post.findUniqueOrThrow({ where: { id }, include: postInclude(authorId) });
    return (await this.toDtos([row]))[0];
  }

  /** Tác giả sửa nội dung (và chủ đề nếu gửi kèm) bài của mình; ghi editedAt để người đọc biết bài đã sửa. */
  async updatePost(authorId: string, postId: string, input: { body?: unknown; topic?: unknown }): Promise<PostDto> {
    const post = await this.prisma.post.findFirst({ where: { id: postId, hiddenAt: null }, select: { authorId: true, topic: true } });
    if (!post) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết này.');
    if (post.authorId !== authorId) throw new AppError(403, 'FORBIDDEN', 'Bạn chỉ sửa được bài viết của mình.');
    await this.safety.assertNotRestricted(authorId, 'POST');
    const data = parseInput(postSchema.pick({ topic: true, body: true }), { topic: input.topic ?? post.topic, body: input.body });
    assertClean(data.body);
    await this.prisma.post.update({ where: { id: postId }, data: { body: data.body, topic: data.topic, editedAt: this.clock.now() } });
    const row = await this.prisma.post.findUniqueOrThrow({ where: { id: postId }, include: postInclude(authorId) });
    return (await this.toDtos([row]))[0];
  }

  /** Tìm bài theo nội dung, không dấu, không phân biệt hoa thường; mới nhất trước. `cursor` = id bài cuối trang trước. */
  async searchPosts(viewerId: string, q: string, opts: { cursor?: string; limit?: number } = {}): Promise<Page<PostDto>> {
    const needle = toSearch(q);
    if (!needle) return { items: [], nextCursor: null };
    const limit = clampLimit(opts.limit);
    const pattern = `%${escapeLike(needle)}%`;
    const cursor = opts.cursor
      ? Prisma.sql`AND (p."createdAt", p."id") < (SELECT c."createdAt", c."id" FROM "Post" c WHERE c."id" = ${opts.cursor})`
      : Prisma.empty;
    const hits = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT p."id" FROM "Post" p
      WHERE p."hiddenAt" IS NULL AND replace(unaccent(lower(p."body")), 'đ', 'd') LIKE ${pattern} ${cursor}
      ORDER BY p."createdAt" DESC, p."id" DESC
      LIMIT ${limit + 1}`);
    const page = paginate(hits, limit, (r) => r.id);
    const rows = await this.prisma.post.findMany({ where: { id: { in: page.items.map((r) => r.id) } }, include: postInclude(viewerId) });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return { items: await this.toDtos(page.items.flatMap((r) => (byId.has(r.id) ? [byId.get(r.id)!] : []))), nextCursor: page.nextCursor };
  }

  /** Một bài (mở từ thông báo hoặc liên kết). Bài đã ẩn/xóa thì 404. */
  async getPost(viewerId: string, postId: string): Promise<PostDto> {
    const row = await this.prisma.post.findFirst({ where: { id: postId, hiddenAt: null }, include: postInclude(viewerId) });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Bài viết này không còn nữa.');
    return (await this.toDtos([row]))[0];
  }

  async listFeed(userId: string, q: ListFeedInput): Promise<Page<PostDto>> {
    const limit = clampLimit(q.limit);
    const where: Prisma.PostWhereInput = { hiddenAt: null };
    if (q.topic !== undefined) where.topic = parseInput(z.enum(TOPICS, { error: 'Chủ đề không hợp lệ.' }), q.topic);
    if (q.departmentId) where.departmentId = q.departmentId;
    if (q.pageId) where.pageId = q.pageId;
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      where.AND = [{ OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] }];
    }
    const rows = await this.prisma.post.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: postInclude(userId),
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.toDtos(page.items), nextCursor: page.nextCursor };
  }

  /** Bài của một người trên trang cá nhân (không gồm bài thay mặt trang). Cùng quy tắc xem hồ sơ: chặn → 404, chính sách → 403. */
  async listUserPosts(viewerId: string, userId: string, q: { cursor?: string; limit?: number } = {}): Promise<Page<PostDto>> {
    await this.users.getProfile(viewerId, userId);
    const limit = clampLimit(q.limit);
    const where: Prisma.PostWhereInput = { hiddenAt: null, authorId: userId, pageId: null };
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      where.AND = [{ OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] }];
    }
    const rows = await this.prisma.post.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: postInclude(viewerId),
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.toDtos(page.items), nextCursor: page.nextCursor };
  }

  /** Thả hoặc đổi cảm xúc (mặc định Thích). Mỗi người một cảm xúc cho mỗi bài. */
  async react(userId: string, postId: string, kind: unknown = 'LIKE'): Promise<ReactionDto> {
    const k = parseInput(z.enum(REACTION_KINDS, { error: 'Cảm xúc không hợp lệ.' }), kind ?? 'LIKE');
    await this.requireVisible(postId);
    await this.prisma.reaction.upsert({
      where: { postId_userId: { postId, userId } },
      update: { kind: k },
      create: { postId, userId, kind: k },
    });
    await this.notifyAuthor(userId, postId, 'post.reacted', (name) => (k === 'LIKE' ? `${name} đã thích bài viết của bạn` : `${name} đã bày tỏ cảm xúc ${REACTION_EMOJI[k]} về bài viết của bạn`), null, true);
    return this.reactionState(userId, postId);
  }

  /**
   * Báo tác giả bài khi có người khác tương tác. `once`: mỗi người chỉ báo một lần cho mỗi bài
   * (bỏ thích rồi thích lại không báo lại). Lỗi gửi thông báo không làm hỏng thao tác chính.
   */
  private async notifyAuthor(actorId: string, postId: string, type: string, title: (name: string) => string, body: string | null, once = false) {
    try {
      const post = await this.prisma.post.findUnique({ where: { id: postId }, select: { authorId: true, body: true } });
      if (!post || post.authorId === actorId) return;
      if (once) {
        const dup = await this.prisma.notification.findFirst({
          where: { userId: post.authorId, type, AND: [{ payload: { path: ['postId'], equals: postId } }, { payload: { path: ['actorId'], equals: actorId } }] },
          select: { id: true },
        });
        if (dup) return;
      }
      const actor = await this.users.findById(actorId);
      await this.notifications.notify([post.authorId], type, {
        title: title(actor?.name ?? 'Một người'),
        body: body ?? excerpt(post.body),
        url: `/?post=${postId}`,
        postId,
        actorId,
      });
    } catch {
      // Thông báo là phụ: không chặn thích/bình luận.
    }
  }

  async unreact(userId: string, postId: string): Promise<ReactionDto> {
    await this.requireVisible(postId);
    await this.prisma.reaction.deleteMany({ where: { postId, userId } });
    return this.reactionState(userId, postId);
  }

  async comment(userId: string, postId: string, body: unknown): Promise<CommentDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const data = parseInput(commentSchema, { body });
    assertClean(data.body);
    await this.requireVisible(postId);
    const row = await this.prisma.comment.create({ data: { postId, authorId: userId, body: data.body } });
    await this.notifyAuthor(userId, postId, 'post.commented', (name) => `${name} đã bình luận bài viết của bạn`, excerpt(data.body));
    return (await this.toCommentDtos([row]))[0];
  }

  async listComments(_userId: string, postId: string, q: { cursor?: string; limit?: number } = {}): Promise<Page<CommentDto>> {
    await this.requireVisible(postId);
    const limit = clampLimit(q.limit);
    const where: Prisma.CommentWhereInput = { postId, hiddenAt: null };
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      where.AND = [{ OR: [{ createdAt: { gt: c.createdAt } }, { createdAt: c.createdAt, id: { gt: c.id } }] }];
    }
    const rows = await this.prisma.comment.findMany({
      where,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.toCommentDtos(page.items), nextCursor: page.nextCursor };
  }

  /** Việc 8 gọi: kiểm duyệt viên hoặc quản trị ẩn bài. Ẩn lại bài đã ẩn là không đổi gì. */
  async hidePost(actorId: string, postId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền ẩn bài viết.');
    await this.setHidden(postId);
  }

  /** Kiểm duyệt viên bỏ ẩn bài (sửa khi ẩn nhầm). */
  async unhidePost(actorId: string, postId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền bỏ ẩn bài viết.');
    await this.prisma.post.updateMany({ where: { id: postId }, data: { hiddenAt: null } });
  }

  /** Kiểm duyệt viên bỏ ẩn bình luận. */
  async unhideComment(actorId: string, commentId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền bỏ ẩn bình luận.');
    await this.prisma.comment.updateMany({ where: { id: commentId }, data: { hiddenAt: null } });
  }

  /** Thông tin tối thiểu của bài cho hàng đợi báo cáo; không kiểm quyền. */
  async getPostBrief(postId: string) {
    const p = await this.prisma.post.findUnique({ where: { id: postId }, select: { id: true, body: true, authorId: true, hiddenAt: true } });
    if (!p) return null;
    const author = await this.users.findById(p.authorId);
    return { id: p.id, body: p.body, authorId: p.authorId, authorName: author?.name ?? null, hidden: p.hiddenAt !== null };
  }

  /** Bình luận chưa ẩn nằm trong bài chưa ẩn mới "thấy được". */
  async getCommentBrief(commentId: string) {
    const c = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, body: true, authorId: true, hiddenAt: true, post: { select: { hiddenAt: true } } },
    });
    if (!c) return null;
    const author = await this.users.findById(c.authorId);
    return { id: c.id, body: c.body, authorId: c.authorId, authorName: author?.name ?? null, hidden: c.hiddenAt !== null || c.post.hiddenAt !== null };
  }

  /** Việc 8 gọi: kiểm duyệt viên hoặc quản trị ẩn bình luận. Ẩn lại là không đổi gì. */
  async hideComment(actorId: string, commentId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền ẩn bình luận.');
    const c = await this.prisma.comment.findUnique({ where: { id: commentId }, select: { id: true } });
    if (!c) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận này.');
    await this.prisma.comment.updateMany({ where: { id: commentId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
  }

  /** Tác giả xóa bài của mình (ẩn mềm bằng hiddenAt); kiểm duyệt viên và quản trị xóa được mọi bài. */
  async deletePost(actorId: string, postId: string): Promise<void> {
    const post = await this.prisma.post.findFirst({ where: { id: postId, hiddenAt: null }, select: { authorId: true } });
    if (!post) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết này.');
    const byStaff = post.authorId !== actorId;
    if (byStaff) await this.users.assertStaff(actorId, 'Bạn chỉ xóa được bài viết của mình.');
    await this.setHidden(postId);
    if (byStaff) await this.audit.audit(actorId, 'post.hide', 'Post', postId, { via: 'delete' });
  }

  private async setHidden(postId: string): Promise<void> {
    const post = await this.prisma.post.findUnique({ where: { id: postId }, select: { id: true } });
    if (!post) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết này.');
    await this.prisma.post.updateMany({ where: { id: postId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
  }

  private async requireVisible(postId: string): Promise<void> {
    if (!(await this.isPostVisible(postId))) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết này.');
  }

  private async reactionState(userId: string, postId: string): Promise<ReactionDto> {
    const [reactionCount, mine, top] = await Promise.all([
      this.prisma.reaction.count({ where: { postId } }),
      this.prisma.reaction.findUnique({ where: { postId_userId: { postId, userId } }, select: { kind: true } }),
      this.topReactions([postId]),
    ]);
    const myReaction = (mine?.kind as ReactionKind | undefined) ?? null;
    return { reactionCount, reactedByMe: !!myReaction, myReaction, topReactions: top.get(postId) ?? [] };
  }

  /** Tối đa 3 loại cảm xúc nhiều nhất của mỗi bài; bằng nhau thì theo thứ tự REACTION_KINDS. */
  private async topReactions(postIds: string[]): Promise<Map<string, ReactionKind[]>> {
    const out = new Map<string, ReactionKind[]>();
    if (postIds.length === 0) return out;
    const groups = await this.prisma.reaction.groupBy({ by: ['postId', 'kind'], where: { postId: { in: postIds } }, _count: { _all: true } });
    const order = (k: string) => REACTION_KINDS.indexOf(k as ReactionKind);
    for (const id of postIds) {
      const kinds = groups
        .filter((g) => g.postId === id)
        .sort((a, b) => b._count._all - a._count._all || order(a.kind) - order(b.kind))
        .slice(0, 3)
        .map((g) => g.kind as ReactionKind);
      out.set(id, kinds);
    }
    return out;
  }

  private async authorsOf(ids: string[]): Promise<Map<string, PostAuthorDto>> {
    const users = await this.users.findByIds([...new Set(ids)]);
    return new Map(users.map((u) => [u.id, { id: u.id, name: u.name, role: u.role, avatarUrl: avatarUrlOf(u) }]));
  }

  private async toDtos(rows: PostRow[]): Promise<PostDto[]> {
    const [authors, top] = await Promise.all([this.authorsOf(rows.map((r) => r.authorId)), this.topReactions(rows.map((r) => r.id))]);
    return rows.map((r) => ({
      id: r.id,
      author: authors.get(r.authorId) ?? { id: r.authorId, name: 'Người dùng đã xóa', role: 'STUDENT', avatarUrl: null },
      topic: r.topic as Topic,
      page: r.page ? ({ id: r.page.id, name: r.page.name, kind: r.page.kind } satisfies PageRefDto) : null,
      departmentId: r.departmentId,
      body: r.body,
      images: r.images.map((i) => ({ id: i.id, url: attachmentUrl(i.id) })),
      reactionCount: r._count.reactions,
      commentCount: r._count.comments,
      reactedByMe: r.reactions.length > 0,
      myReaction: (r.reactions[0]?.kind as ReactionKind | undefined) ?? null,
      topReactions: top.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
      editedAt: r.editedAt?.toISOString() ?? null,
    }));
  }

  private async toCommentDtos(rows: { id: string; postId: string; authorId: string; body: string; createdAt: Date }[]): Promise<CommentDto[]> {
    const authors = await this.authorsOf(rows.map((r) => r.authorId));
    return rows.map((r) => ({
      id: r.id,
      postId: r.postId,
      author: authors.get(r.authorId) ?? { id: r.authorId, name: 'Người dùng đã xóa', role: 'STUDENT', avatarUrl: null },
      body: r.body,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
