import { Inject, Injectable } from '@nestjs/common';
import type { Page } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { communityInclude, type CommunityRow } from '../../models/community.model';
import { invalid } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { CommunityAccessService } from './community-access.service';

/** Bài Cộng đồng đã lưu. Chỉ người lưu biết; tác giả không được báo và không thấy ở đâu cả. */
@Injectable()
export class CommunitySavesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Lưu rồi thì giữ nguyên giờ lưu cũ. */
  async save(userId: string, postId: string): Promise<void> {
    const post = await this.access.requireVisible(userId, postId);
    if (post.authorId === userId) throw invalid('Đây là bài của bạn, xem ở Bài của tôi.');
    await this.prisma.communitySave.createMany({
      data: [{ userId, postId, createdAt: this.clock.now() }],
      skipDuplicates: true,
    });
  }

  /** Không báo gì về bài, kể cả khi bài đã ẩn hay không tồn tại, để không lộ bài còn hay không. */
  async unsave(userId: string, postId: string): Promise<void> {
    await this.prisma.communitySave.deleteMany({ where: { userId, postId } });
  }

  /** Những bài trong `postIds` mà người này đã lưu. */
  async savedAmong(userId: string, postIds: string[]): Promise<Set<string>> {
    const saves = await this.prisma.communitySave.findMany({
      where: { userId, postId: { in: postIds } },
      select: { postId: true },
    });
    return new Set(saves.map((s) => s.postId));
  }

  /** Bài đã lưu mà giờ vẫn xem được, lưu sau đứng trước. Con trỏ tính theo lượt lưu, không theo bài. */
  async list(userId: string, q: PageOptions): Promise<Page<CommunityRow>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.communitySave.findMany({
      where: { userId, post: await this.access.visibleTo(userId), ...olderThanCursor(q.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: { post: { include: communityInclude } },
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: items.map((s) => s.post), nextCursor };
  }
}
