import { Inject, Injectable } from '@nestjs/common';
import { isStaff, type CommunityPostDto, type ConversationDto, type Page } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  communityInclude,
  dayOf,
  fieldsOf,
  parseCommunityFields,
  parseCommunityFilter,
  parseCourseId,
  parsePhotoIds,
  requireCourseKind,
  requireKind,
  toColumns,
  toCommunityPostDto,
  type CommunityFields,
  type CommunityListInput,
  type CommunityPostInput,
  type CommunityRow,
} from '../../models/community.model';
import { conflict, invalid } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { VN_OFFSET_MS } from '../../utils/time';
import { AttachmentsService } from '../chat/attachments.service';
import { ConversationsService } from '../chat/conversations.service';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { CommunityAccessService } from './community-access.service';
import { CommunitySavesService } from './community-saves.service';

/** Bài Cộng đồng của cả sáu mục. Ô nào của mục nào nằm ở COMMUNITY_RULES. "Xóa" là ẩn mềm: ghi hiddenAt. */
@Injectable()
export class CommunityPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly saves: CommunitySavesService,
    private readonly attachments: AttachmentsService,
    private readonly conversations: ConversationsService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async create(userId: string, input: CommunityPostInput): Promise<CommunityPostDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = requireKind(input.kind);
    const fields = parseCommunityFields(kind, input, this.today());
    const photoIds = parsePhotoIds(input.photoIds);
    await this.classes.findCourseId(fields.courseId);
    const post = await this.prisma.$transaction(async (tx) => {
      const { id } = await tx.communityPost.create({
        data: { authorId: userId, kind, ...toColumns(fields), createdAt: this.clock.now() },
      });
      await this.attachPhotos(tx, userId, id, photoIds);
      return tx.communityPost.findUniqueOrThrow({ where: { id }, include: communityInclude });
    });
    return this.toDto(userId, post);
  }

  async get(userId: string, id: string): Promise<CommunityPostDto> {
    return this.toDto(userId, await this.access.requireVisible(userId, id));
  }

  async list(userId: string, q: CommunityListInput): Promise<Page<CommunityPostDto>> {
    return this.page(userId, { ...parseCommunityFilter(q), ...(await this.access.listedFor(userId)) }, q);
  }

  /** Bài của chính mình ở cả sáu mục, kể cả bài đã xong. */
  async mine(userId: string, q: PageOptions): Promise<Page<CommunityPostDto>> {
    return this.page(userId, { ...(await this.access.visibleTo(userId)), authorId: userId }, q);
  }

  /** Bài đã lưu ở cả sáu mục, kể cả bài đã xong; lưu sau đứng trước. */
  async saved(userId: string, q: PageOptions): Promise<Page<CommunityPostDto>> {
    const { items, nextCursor } = await this.saves.list(userId, q);
    return { items: await this.toDtos(userId, items), nextCursor };
  }

  /** Các môn đang có bài trong mục này, để chọn khi lọc. */
  async courses(userId: string, kind: unknown) {
    return this.prisma.course.findMany({
      where: { communityPosts: { some: { kind: requireCourseKind(kind), ...(await this.access.listedFor(userId)) } } },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Ô không gửi thì giữ nguyên, gửi null thì xóa. Trộn xong mới kiểm, nên sửa bài cũ phải điền đủ ô bắt buộc.
   * `photoIds` là danh sách đầy đủ muốn giữ: ảnh của bài mà không có trong đó thì mất hẳn.
   */
  async update(userId: string, id: string, input: CommunityPostInput): Promise<CommunityPostDto> {
    const { kind } = await this.access.requireOwn(userId, id);
    await this.safety.assertNotRestricted(userId, 'POST');
    if (input.kind !== undefined && input.kind !== kind) throw invalid('Không đổi được mục của bài đã đăng.');
    await this.classes.findCourseId(parseCourseId(input.courseId));
    const photoIds = input.photoIds === undefined ? null : parsePhotoIds(input.photoIds);
    const { post, dropped } = await this.prisma.$transaction(async (tx) => {
      const before = await this.access.lock(tx, id);
      const old = fieldsOf(before);
      const names = Object.keys(old) as (keyof CommunityFields)[];
      const merged = Object.fromEntries(names.map((n) => [n, input[n] === undefined ? old[n] : input[n]]));
      const fields = parseCommunityFields(kind, merged, this.today());
      const dropped = photoIds ? before.photos.filter((p) => !photoIds.includes(p.id)) : [];
      const added = photoIds ? photoIds.filter((photoId) => !before.photos.some((p) => p.id === photoId)) : [];
      if (names.every((n) => fields[n] === old[n]) && !dropped.length && !added.length)
        return { post: before, dropped };
      await this.attachPhotos(tx, userId, id, added);
      await tx.attachment.deleteMany({ where: { id: { in: dropped.map((p) => p.id) } } });
      const post = await tx.communityPost.update({
        where: { id },
        data: { ...toColumns(fields), editedAt: this.clock.now() },
        include: communityInclude,
      });
      return { post, dropped };
    });
    await this.attachments.removeFiles(dropped);
    return this.toDto(userId, post);
  }

  /** Bài rời danh sách chung và hết nhận liên hệ. Đã xong rồi thì giữ nguyên lúc xong. */
  async markDone(userId: string, id: string): Promise<CommunityPostDto> {
    await this.access.requireOwn(userId, id);
    await this.prisma.communityPost.updateMany({
      where: { id, ...(await this.access.listedFor(userId)) },
      data: { doneAt: this.clock.now() },
    });
    return this.get(userId, id);
  }

  /** Bài về đúng chỗ cũ theo giờ đăng. Coi như đăng lại, nên người bị hạn chế đăng bài không làm được. */
  async reopen(userId: string, id: string): Promise<CommunityPostDto> {
    await this.access.requireOwn(userId, id);
    await this.safety.assertNotRestricted(userId, 'POST');
    await this.prisma.communityPost.updateMany({
      where: { id, ...(await this.access.visibleTo(userId)) },
      data: { doneAt: null },
    });
    return this.get(userId, id);
  }

  async remove(actorId: string, id: string): Promise<void> {
    const post = await this.access.requireVisible(actorId, id);
    const byStaff = await this.users.actsAsStaff(actorId, post.authorId, 'Bạn chỉ xóa được bài đăng của mình.');
    const { count } = await this.prisma.communityPost.updateMany({
      where: { id, hiddenAt: null },
      data: { hiddenAt: this.clock.now() },
    });
    if (byStaff && count)
      await this.safety.audit(actorId, 'community_post.hide', 'CommunityPost', id, { via: 'delete' });
  }

  async contact(userId: string, id: string): Promise<ConversationDto> {
    const { authorId, doneAt } = await this.access.requireVisible(userId, id);
    if (doneAt && authorId !== userId) throw conflict('Bài này đã xong.');
    return this.conversations.contactAuthor(userId, authorId);
  }

  private async page(
    userId: string,
    where: Prisma.CommunityPostWhereInput,
    q: PageOptions,
  ): Promise<Page<CommunityPostDto>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.communityPost.findMany({
      where: { ...where, ...olderThanCursor(q.cursor) },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: communityInclude,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await this.toDtos(userId, items), nextCursor };
  }

  private async attachPhotos(tx: Prisma.TransactionClient, userId: string, communityPostId: string, ids: string[]) {
    await this.attachments.assertPhotos(userId, ids, tx);
    await this.attachments.claimPhotos(tx, userId, ids, { communityPostId });
  }

  /** Hôm nay theo giờ Việt Nam. */
  private today(): string {
    return dayOf(new Date(this.clock.now().getTime() + VN_OFFSET_MS));
  }

  private async toDto(viewerId: string, post: CommunityRow): Promise<CommunityPostDto> {
    return (await this.toDtos(viewerId, [post]))[0];
  }

  private async toDtos(viewerId: string, posts: CommunityRow[]): Promise<CommunityPostDto[]> {
    const viewer = { id: viewerId, isStaff: isStaff((await this.users.findById(viewerId))?.role) };
    const saved = await this.saves.savedAmong(
      viewerId,
      posts.map((p) => p.id),
    );
    return posts.map((post) => toCommunityPostDto(post, viewer, saved.has(post.id)));
  }
}
