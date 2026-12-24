import { Inject, Injectable } from '@nestjs/common';
import { COMMUNITY_KINDS, isStaff, type CommunityPostDto, type ConversationDto, type Page } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import {
  communityInclude,
  dayOf,
  fieldsOf,
  parseCommunityFields,
  parseCourseId,
  requireOneOf,
  toColumns,
  toCommunityPostDto,
  type CommunityFields,
  type CommunityListInput,
  type CommunityPostInput,
  type CommunityRow,
} from '../../models/community.model';
import { invalid } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor } from '../../utils/pagination';
import { VN_OFFSET_MS } from '../../utils/time';
import { ConversationsService } from '../chat/conversations.service';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { CommunityAccessService } from './community-access.service';

const KIND_LABEL = 'Mục';

/** Bài Cộng đồng của cả sáu mục. Ô nào của mục nào nằm ở COMMUNITY_RULES. "Xóa" là ẩn mềm: ghi hiddenAt. */
@Injectable()
export class CommunityPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly conversations: ConversationsService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async create(userId: string, input: CommunityPostInput): Promise<CommunityPostDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = requireOneOf(input.kind, COMMUNITY_KINDS, KIND_LABEL);
    const fields = parseCommunityFields(kind, input, this.today());
    await this.classes.findCourseId(fields.courseId);
    const post = await this.prisma.communityPost.create({
      data: { authorId: userId, kind, ...toColumns(fields), createdAt: this.clock.now() },
      include: communityInclude,
    });
    return this.toDto(userId, post);
  }

  async get(userId: string, id: string): Promise<CommunityPostDto> {
    return this.toDto(userId, await this.access.requireVisible(userId, id));
  }

  async list(userId: string, q: CommunityListInput): Promise<Page<CommunityPostDto>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.communityPost.findMany({
      where: {
        ...(await this.access.visibleTo(userId)),
        kind: requireOneOf(q.kind, COMMUNITY_KINDS, KIND_LABEL),
        ...olderThanCursor(q.cursor),
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: communityInclude,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await this.toDtos(userId, items), nextCursor };
  }

  /** Ô không gửi thì giữ nguyên, gửi null thì xóa. Trộn xong mới kiểm, nên sửa bài cũ phải điền đủ ô bắt buộc. */
  async update(userId: string, id: string, input: CommunityPostInput): Promise<CommunityPostDto> {
    const { kind } = await this.access.requireOwn(userId, id);
    await this.safety.assertNotRestricted(userId, 'POST');
    if (input.kind !== undefined && input.kind !== kind) throw invalid('Không đổi được mục của bài đã đăng.');
    await this.classes.findCourseId(parseCourseId(input.courseId));
    const post = await this.prisma.$transaction(async (tx) => {
      const before = await this.access.lock(tx, id);
      const old = fieldsOf(before);
      const names = Object.keys(old) as (keyof CommunityFields)[];
      const merged = Object.fromEntries(names.map((n) => [n, input[n] === undefined ? old[n] : input[n]]));
      const fields = parseCommunityFields(kind, merged, this.today());
      if (names.every((n) => fields[n] === old[n])) return before;
      return tx.communityPost.update({
        where: { id },
        data: { ...toColumns(fields), editedAt: this.clock.now() },
        include: communityInclude,
      });
    });
    return this.toDto(userId, post);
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
    return this.conversations.contactAuthor(userId, (await this.access.requireVisible(userId, id)).authorId);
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
    return posts.map((post) => toCommunityPostDto(post, viewer));
  }
}
