import { Injectable, Logger } from '@nestjs/common';
import { attachmentUrl, GROUP_PINS_MAX, needsApproval, type GroupImageDto, type Page, type PostDto } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { WAITING_POST, type CreatePostInput } from '../../models/feed.model';
import { seenPostSchema } from '../../models/group.model';
import { conflict, errorMessage, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { excerpt } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { PostsService } from '../feed/posts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { GroupAccessService } from './group-access.service';

type NamedGroup = { id: string; name: string };
type LivePost = { id: string; authorId: string; body: string };

/** Bài trong hội nhóm: đăng, duyệt, ghim, ảnh. Bình luận, cảm xúc, sửa, xóa đi chung đường với bài thường. */
@Injectable()
export class GroupPostsService {
  private readonly logger = new Logger(GroupPostsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: GroupAccessService,
    private readonly posts: PostsService,
    private readonly notifications: NotificationsService,
    private readonly users: UsersService,
  ) {}

  /** Nhóm bật duyệt bài thì bài của thành viên thường phải chờ. */
  async create(userId: string, groupId: string, input: Omit<CreatePostInput, 'pageId'>): Promise<PostDto> {
    const { group, membership } = await this.access.requireMember(userId, groupId);
    const pending = needsApproval(group.approvePosts, membership?.role);
    const post = await this.posts.createPost(userId, input, { groupId, pending });
    if (pending)
      await this.posts.notifyReviewers(userId, group, post.body, (name, g) => `${name} gửi bài chờ duyệt trong ${g}`);
    else await this.announce(group, { id: post.id, authorId: userId, body: post.body }).catch(this.logFailure);
    return post;
  }

  /** Bài đã lên, mới nhất trước; bài đang ghim nằm ở `listPinned`. */
  async list(viewerId: string, groupId: string, page: PageOptions): Promise<Page<PostDto>> {
    const view = await this.access.requireContent(viewerId, groupId);
    return this.posts.listPosts(viewerId, { ...this.access.groupPosts(viewerId, view), pinnedAt: null }, page);
  }

  /** Ghim sau đứng trước. */
  async listPinned(viewerId: string, groupId: string): Promise<Page<PostDto>> {
    const view = await this.access.requireContent(viewerId, groupId);
    const pinned = { ...this.access.groupPosts(viewerId, view), pinnedAt: { not: null } };
    const { items } = await this.posts.listPosts(viewerId, pinned);
    return { items: items.sort((a, b) => (b.pinnedAt ?? '').localeCompare(a.pinnedAt ?? '')), nextCursor: null };
  }

  /**
   * Trưởng và phó nhóm thấy mọi việc cần duyệt, kể cả bản sửa. Thành viên thường chỉ thấy bài mới của mình: bản sửa đã có
   * nhãn ngay trên bài đang đăng.
   */
  async listPending(viewerId: string, groupId: string, page: PageOptions): Promise<Page<PostDto>> {
    const { isManager } = await this.access.requireMember(viewerId, groupId);
    const waiting = isManager ? WAITING_POST : { pendingAt: { not: null }, authorId: viewerId };
    return this.posts.listPosts(viewerId, { groupId, ...waiting }, page);
  }

  /**
   * Duyệt hoặc từ chối một bài đang chờ, hoặc bản sửa đang chờ của bài đã lên, rồi báo tác giả. `seenInput` là nội dung
   * người duyệt đang nhìn: bài đã đổi hoặc người khác vừa xử lý xong thì 409.
   */
  async settle(actorId: string, groupId: string, postId: string, verdict: 'approve' | 'reject', seenInput: unknown) {
    const { group } = await this.access.requireManager(actorId, groupId);
    const seen = parseInput(seenPostSchema, seenInput ?? {});
    const approved = verdict === 'approve';
    // Dùng giờ hệ thống như mọi bài khác (cột createdAt do CSDL ghi), không theo đồng hồ tua của bản demo.
    const now = new Date();
    const where = { id: postId, groupId, hiddenAt: null };
    const noEdit = { editTopic: null, editBody: null };
    const [first] = await this.prisma.post.updateManyAndReturn({
      where: { ...where, ...seen, pendingAt: { not: null } },
      // Lấy giờ duyệt làm giờ đăng để bài hiện đúng chỗ trên bảng tin.
      data: approved ? { pendingAt: null, createdAt: now } : { hiddenAt: now },
    });
    const [edited] = first
      ? []
      : await this.prisma.post.updateManyAndReturn({
          where: { ...where, editTopic: seen.topic, editBody: seen.body },
          data: approved ? { ...seen, editedAt: now, ...noEdit } : noEdit,
        });
    const post = first ?? edited;
    if (!post) {
      const waiting = await this.prisma.post.count({ where: { id: postId, groupId, ...WAITING_POST } });
      throw conflict(waiting ? 'Bài vừa được sửa, hãy xem lại bản mới.' : 'Bài này không còn chờ duyệt.');
    }
    await this.tellAuthor(group, { ...post, body: seen.body }, approved, !!edited).catch(this.logFailure);
    if (first && approved) await this.announce(group, post).catch(this.logFailure);
  }

  /** Bài đã lưu xong nên không báo được tin thì chỉ ghi log. */
  private readonly logFailure = (e: unknown) => this.logger.error(`Không báo được tin của nhóm: ${errorMessage(e)}`);

  /** Báo tác giả bài hoặc bản sửa được duyệt hay không. Tác giả đã rời nhóm thì không gửi nữa. */
  private async tellAuthor(group: NamedGroup, post: LivePost, approved: boolean, edited: boolean): Promise<void> {
    const author = await this.access.findGroup(post.authorId, group.id);
    if (!author?.isMember) return;
    const what = edited ? `Bản sửa bài của bạn trong ${group.name}` : `Bài của bạn trong ${group.name}`;
    const refused = edited ? 'không được duyệt, bài cũ vẫn giữ nguyên' : 'bị từ chối';
    await this.notifications.notify(
      [post.authorId],
      approved ? 'group.post_approved' : 'group.post_rejected',
      {
        title: `${what} ${approved ? 'đã được duyệt' : refused}`,
        body: excerpt(post.body),
        url: approved || edited ? `/?post=${post.id}` : `/groups/${group.id}`,
      },
      { groupId: group.id },
    );
  }

  /** Bài vừa lên: báo thành viên đã chọn "Mọi bài mới", trừ người viết. */
  private async announce(group: NamedGroup, post: LivePost): Promise<void> {
    const members = await this.prisma.socialGroupMember.findMany({
      where: { groupId: group.id, status: 'ACTIVE', notify: 'ALL', userId: { not: post.authorId } },
      select: { userId: true },
    });
    if (members.length === 0) return;
    const author = (await this.users.findById(post.authorId))?.name ?? 'Một người';
    await this.notifications.notify(
      members.map((m) => m.userId),
      'group.post_new',
      {
        title: `${author} đăng bài trong ${group.name}`,
        body: excerpt(post.body),
        url: `/?post=${post.id}`,
        groupName: group.name,
        count: 1,
      },
      { groupId: group.id, actorId: post.authorId },
    );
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
    const view = await this.access.requireContent(viewerId, groupId);
    const limit = clampLimit(page.limit, 30);
    const rows = await this.prisma.attachment.findMany({
      where: { post: this.access.groupPosts(viewerId, view), AND: olderThanCursor(page.cursor) },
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
}
