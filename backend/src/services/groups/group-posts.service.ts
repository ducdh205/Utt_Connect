import { Injectable } from '@nestjs/common';
import { attachmentUrl, GROUP_PINS_MAX, type GroupImageDto, type Page, type PostDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import type { CreatePostInput } from '../../models/feed.model';
import { conflict, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { excerpt } from '../../utils/text';
import { PostsService } from '../feed/posts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { GroupAccessService } from './group-access.service';

/** Bài trong hội nhóm: đăng, duyệt, ghim, ảnh. Bình luận, cảm xúc, sửa, xóa đi chung đường với bài thường. */
@Injectable()
export class GroupPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GroupAccessService,
    private readonly posts: PostsService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Nhóm bật duyệt bài thì bài của thành viên thường phải chờ. */
  async create(userId: string, groupId: string, input: Omit<CreatePostInput, 'pageId'>): Promise<PostDto> {
    const { group, isManager } = await this.access.requireMember(userId, groupId);
    const pending = group.approvePosts && !isManager;
    const post = await this.posts.createPost(userId, input, { groupId, pending });
    if (pending) {
      const managers = await this.prisma.socialGroupMember.findMany({
        where: { groupId, status: 'ACTIVE', role: { in: ['LEADER', 'DEPUTY'] } },
        select: { userId: true },
      });
      const author = (await this.users.findById(userId))?.name ?? 'Một người';
      await this.notifications.notify(
        managers.map((m) => m.userId),
        'group.post_pending',
        {
          title: `${author} gửi bài chờ duyệt trong ${group.name}`,
          body: excerpt(post.body),
          url: `/groups/${groupId}?tab=manage`,
        },
      );
    }
    return post;
  }

  /** Bài đã lên, mới nhất trước; bài đang ghim nằm ở `listPinned`. */
  async list(viewerId: string, groupId: string, page: PageOptions): Promise<Page<PostDto>> {
    await this.access.requireContent(viewerId, groupId);
    return this.posts.listPosts(viewerId, { groupId, pendingAt: null, pinnedAt: null }, page);
  }

  /** Ghim sau đứng trước. */
  async listPinned(viewerId: string, groupId: string): Promise<Page<PostDto>> {
    await this.access.requireContent(viewerId, groupId);
    const { items } = await this.posts.listPosts(viewerId, { groupId, pendingAt: null, pinnedAt: { not: null } });
    return { items: items.sort((a, b) => (b.pinnedAt ?? '').localeCompare(a.pinnedAt ?? '')), nextCursor: null };
  }

  /** Bài đang chờ: trưởng và phó nhóm thấy hết, thành viên thường thấy bài của mình. */
  async listPending(viewerId: string, groupId: string, page: PageOptions): Promise<Page<PostDto>> {
    const { isManager } = await this.access.requireMember(viewerId, groupId);
    const authorId = isManager ? undefined : viewerId;
    return this.posts.listPosts(viewerId, { groupId, pendingAt: { not: null }, authorId }, page);
  }

  /**
   * Bài lấy giờ duyệt làm giờ đăng để hiện đúng chỗ trên bảng tin. Dùng giờ hệ thống như mọi bài khác (cột createdAt do
   * CSDL ghi), không theo đồng hồ tua của bản demo.
   */
  async approve(actorId: string, groupId: string, postId: string): Promise<void> {
    await this.settle(actorId, groupId, postId, { pendingAt: null, createdAt: new Date() }, 'group.post_approved');
  }

  async reject(actorId: string, groupId: string, postId: string): Promise<void> {
    await this.settle(actorId, groupId, postId, { hiddenAt: new Date() }, 'group.post_rejected');
  }

  async pin(actorId: string, groupId: string, postId: string): Promise<void> {
    await this.access.requireManager(actorId, groupId);
    await this.prisma.$transaction(async (tx) => {
      // Khóa dòng của nhóm để hai người ghim cùng lúc không vượt giới hạn.
      await tx.$executeRaw`SELECT 1 FROM "SocialGroup" WHERE "id" = ${groupId} FOR UPDATE`;
      const post = await tx.post.findFirst({ where: { id: postId, groupId, hiddenAt: null } });
      if (!post) throw notFound('Không tìm thấy bài viết này.');
      if (post.pendingAt) throw conflict('Hãy duyệt bài trước khi ghim.');
      if (post.pinnedAt) return;
      const pinned = await tx.post.count({ where: { groupId, hiddenAt: null, pinnedAt: { not: null } } });
      if (pinned >= GROUP_PINS_MAX)
        throw conflict(`Mỗi nhóm ghim tối đa ${GROUP_PINS_MAX} bài. Hãy bỏ ghim một bài trước.`);
      await tx.post.update({ where: { id: postId }, data: { pinnedAt: new Date() } });
    });
  }

  async unpin(actorId: string, groupId: string, postId: string): Promise<void> {
    await this.access.requireManager(actorId, groupId);
    await this.prisma.post.updateMany({ where: { id: postId, groupId }, data: { pinnedAt: null } });
  }

  async listImages(viewerId: string, groupId: string, page: PageOptions): Promise<Page<GroupImageDto>> {
    await this.access.requireContent(viewerId, groupId);
    const limit = clampLimit(page.limit, 30);
    const rows = await this.prisma.attachment.findMany({
      where: { post: { groupId, hiddenAt: null, pendingAt: null }, AND: olderThanCursor(page.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      select: { id: true, createdAt: true, width: true, height: true, postId: true },
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return {
      items: items.map((i) => ({
        id: i.id,
        url: attachmentUrl(i.id),
        width: i.width,
        height: i.height,
        postId: i.postId!,
      })),
      nextCursor,
    };
  }

  /** Duyệt hoặc từ chối một bài đang chờ rồi báo tác giả; người khác vừa xử lý xong thì 409. */
  private async settle(
    actorId: string,
    groupId: string,
    postId: string,
    data: { pendingAt?: null; createdAt?: Date; hiddenAt?: Date },
    type: 'group.post_approved' | 'group.post_rejected',
  ): Promise<void> {
    const { group } = await this.access.requireManager(actorId, groupId);
    const waiting = { id: postId, groupId, hiddenAt: null, pendingAt: { not: null } };
    const [post] = await this.prisma.post.updateManyAndReturn({ where: waiting, data });
    if (!post) throw conflict('Bài này không còn chờ duyệt.');
    const approved = type === 'group.post_approved';
    // Tác giả đã rời nhóm thì không gửi nữa.
    const author = await this.access.findGroup(post.authorId, groupId);
    if (!author?.isMember) return;
    await this.notifications.notify([post.authorId], type, {
      title: approved ? `Bài của bạn trong ${group.name} đã được duyệt` : `Bài của bạn trong ${group.name} bị từ chối`,
      body: excerpt(post.body),
      url: approved ? `/?post=${postId}` : `/groups/${groupId}`,
    });
  }
}
