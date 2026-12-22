import { Inject, Injectable } from '@nestjs/common';
import { COMMUNITY_BODY_MAX, STUDY_KINDS, type ConversationDto, type Page, type StudyPostDto } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import {
  requireKind,
  studyInclude,
  toStudyPostDto,
  type BoardListInput,
  type StudyPostInput,
} from '../../models/community.model';
import { forbidden, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor } from '../../utils/pagination';
import { assertClean } from '../../utils/text';
import { requireText } from '../../utils/validation';
import { ConversationsService } from '../chat/conversations.service';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

/** Bài tìm bạn học, gia sư. "Xóa" là ẩn mềm: ghi hiddenAt. */
@Injectable()
export class StudyPostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async createStudyPost(userId: string, input: StudyPostInput): Promise<StudyPostDto> {
    await this.safety.assertNotRestricted(userId, 'POST');
    const kind = requireKind(input.kind, STUDY_KINDS, 'Loại bài đăng');
    const body = requireText(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(body);
    const courseId = await this.classes.findCourseId(input.courseId);
    const row = await this.prisma.studyPost.create({
      data: { authorId: userId, kind, courseId, body, createdAt: this.clock.now() },
      include: studyInclude,
    });
    return toStudyPostDto(row, userId, (await this.users.findById(userId))?.name);
  }

  async listStudyPosts(userId: string, q: BoardListInput = {}): Promise<Page<StudyPostDto>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.studyPost.findMany({
      where: {
        hiddenAt: null,
        kind: q.kind ? requireKind(q.kind, STUDY_KINDS, 'Loại bài đăng') : undefined,
        courseId: q.courseId || undefined,
        authorId: { notIn: await this.safety.blockedWith(userId) },
        ...olderThanCursor(q.cursor),
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: studyInclude,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    const authors = await this.users.mapByIds(items.map((p) => p.authorId));
    return { items: items.map((p) => toStudyPostDto(p, userId, authors.get(p.authorId)?.name)), nextCursor };
  }

  async updateStudyPost(userId: string, id: string, input: Omit<StudyPostInput, 'kind'>): Promise<StudyPostDto> {
    const post = await this.requireVisible(id);
    if (post.authorId !== userId) throw forbidden('Bạn chỉ sửa được bài đăng của mình.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const body = input.body === undefined ? undefined : requireText(input.body, 'Nội dung', COMMUNITY_BODY_MAX);
    assertClean(body);
    const courseId = input.courseId === undefined ? undefined : await this.classes.findCourseId(input.courseId);
    const row = await this.prisma.studyPost.update({ where: { id }, data: { body, courseId }, include: studyInclude });
    return toStudyPostDto(row, userId, (await this.users.findById(userId))?.name);
  }

  async deleteStudyPost(actorId: string, id: string): Promise<void> {
    const post = await this.requireVisible(id);
    const byStaff = await this.users.actsAsStaff(actorId, post.authorId, 'Bạn chỉ xóa được bài đăng của mình.');
    await this.prisma.studyPost.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    if (byStaff) await this.safety.audit(actorId, 'study_post.hide', 'StudyPost', id, { via: 'delete' });
  }

  async contactStudyPost(userId: string, id: string): Promise<ConversationDto> {
    return this.conversations.contactAuthor(userId, (await this.requireVisible(id)).authorId);
  }

  private async requireVisible(id: string) {
    const post = await this.prisma.studyPost.findFirst({ where: { id, hiddenAt: null } });
    if (!post) throw notFound('Không tìm thấy bài đăng này.');
    return post;
  }
}
