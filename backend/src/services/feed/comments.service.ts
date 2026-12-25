import { Injectable } from '@nestjs/common';
import type { CommentDto, Page } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { commentSchema, toCommentDto } from '../../models/feed.model';
import { type PageOptions, clampLimit, cursorPage, newerThanCursor, OLDEST_FIRST } from '../../utils/pagination';
import { assertClean, excerpt } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { GroupAccessService } from '../groups/group-access.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { PostsService } from './posts.service';

/** Bình luận dưới bài viết. */
@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posts: PostsService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly access: GroupAccessService,
  ) {}

  async comment(userId: string, postId: string, input: unknown): Promise<CommentDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const body = parseInput(commentSchema, input);
    assertClean(body);
    await this.posts.requireInteractive(userId, postId);
    const row = await this.prisma.comment.create({ data: { postId, authorId: userId, body } });
    await this.posts.notifyAuthor(userId, postId, 'post.commented', {
      title: (name) => `${name} đã bình luận bài viết của bạn`,
      body: excerpt(body),
    });
    return toCommentDto(row, await this.users.mapByIds([userId]));
  }

  /** Bình luận người này thấy được, cũ nhất trước. */
  async listComments(viewerId: string, postId: string, page: PageOptions = {}): Promise<Page<CommentDto>> {
    await this.posts.requireVisible(viewerId, postId);
    const limit = clampLimit(page.limit);
    const rows = await this.prisma.comment.findMany({
      where: { postId, AND: [this.access.visibleComments(viewerId), newerThanCursor(page.cursor)] },
      orderBy: OLDEST_FIRST,
      take: limit + 1,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    const users = await this.users.mapByIds(items.map((c) => c.authorId));
    return { items: items.map((c) => toCommentDto(c, users)), nextCursor };
  }
}
