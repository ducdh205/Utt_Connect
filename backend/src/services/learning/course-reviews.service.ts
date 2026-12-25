import { Inject, Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  LIFECYCLE_EVENTS,
  REVIEW_BODY_MAX,
  type CourseReviewDto,
  type Page,
  type ReviewStatusDto,
  type SectionArchivedEvent,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { learningText, reviewInclude, toReviewDto } from '../../models/learning.model';
import { conflict, forbidden, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor, type PageOptions } from '../../utils/pagination';
import { requireScore } from '../../utils/stars';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CourseAccessService } from './course-access.service';

/** Kinh nghiệm học một môn, chỉ người đã học xong được viết; mỗi người một bài cho mỗi môn. */
@Injectable()
export class CourseReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly access: CourseAccessService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Viết lại thì ghi đè bài cũ. */
  async writeCourseReview(
    userId: string,
    input: { courseId: string; body: unknown; difficulty: unknown },
  ): Promise<CourseReviewDto> {
    const { courseId } = input;
    await this.classes.getCourse(courseId);
    await this.safety.assertNotRestricted(userId, 'POST');
    if (!(await this.classes.hasCompletedCourse(userId, courseId))) {
      throw forbidden('Bạn cần học xong môn này (lớp đã lưu trữ) mới viết được kinh nghiệm.');
    }
    const body = learningText(input.body, 'nội dung kinh nghiệm', REVIEW_BODY_MAX);
    const difficulty = requireScore(input.difficulty, 'Độ khó phải là số nguyên từ 1 đến 5.');
    if ((await this.findMine(userId, courseId))?.hiddenAt) {
      throw conflict('Bài kinh nghiệm của bạn về môn này đã bị ẩn sau khi kiểm duyệt nên không sửa được.');
    }
    const row = await this.prisma.courseReview.upsert({
      where: { courseId_userId: { courseId, userId } },
      create: { courseId, userId, body, difficulty },
      update: { body, difficulty },
      include: reviewInclude,
    });
    return toReviewDto(row);
  }

  async listReviews(viewerId: string, courseId: string, page: PageOptions = {}): Promise<Page<CourseReviewDto>> {
    await this.classes.getCourse(courseId);
    const limit = clampLimit(page.limit);
    const rows = await this.prisma.courseReview.findMany({
      where: {
        courseId,
        hiddenAt: null,
        user: await this.access.readableAuthors(viewerId, courseId),
        ...olderThanCursor(page.cursor),
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: reviewInclude,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: items.map(toReviewDto), nextCursor };
  }

  async reviewStatus(userId: string, courseId: string): Promise<ReviewStatusDto> {
    await this.classes.getCourse(courseId);
    const mine = await this.findMine(userId, courseId);
    return {
      completed: await this.classes.hasCompletedCourse(userId, courseId),
      mine: mine && !mine.hiddenAt ? toReviewDto(mine) : null,
    };
  }

  /** Tác giả xóa hẳn bài của mình (để viết lại được); người kiểm duyệt thì ẩn mềm và ghi nhật ký. */
  async deleteReview(actorId: string, id: string): Promise<void> {
    const review = await this.prisma.courseReview.findFirst({ where: { id, hiddenAt: null } });
    if (!review || !(await this.access.canRead(actorId, review.courseId, [review.userId])))
      throw notFound('Không tìm thấy bài kinh nghiệm này.');
    if (!(await this.users.actsAsStaff(actorId, review.userId, 'Bạn chỉ xóa được bài kinh nghiệm của mình.'))) {
      await this.prisma.courseReview.deleteMany({ where: { id, hiddenAt: null } });
      return;
    }
    await this.prisma.courseReview.updateMany({ where: { id, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
    await this.safety.audit(actorId, 'course_review.hide', 'CourseReview', id, { via: 'delete' });
  }

  /** Lớp lưu trữ → mời sinh viên viết kinh nghiệm. */
  @OnEvent(LIFECYCLE_EVENTS.sectionArchived)
  async onSectionArchived({ sectionId }: SectionArchivedEvent): Promise<void> {
    const section = await this.classes.getSectionBrief(sectionId);
    const courseId = await this.classes.courseIdOfSection(sectionId);
    if (!courseId) return;
    await this.notifications.notify(await this.classes.listActiveStudentIds(sectionId), 'course.review_invite', {
      title: `${section.courseName} (${section.code})`,
      body: 'Bạn đã học xong môn này. Hãy chia sẻ kinh nghiệm cho các bạn khóa sau.',
      url: `/courses/${courseId}?tab=experience`,
      sectionId,
      courseId,
    });
  }

  private findMine(userId: string, courseId: string) {
    return this.prisma.courseReview.findUnique({
      where: { courseId_userId: { courseId, userId } },
      include: reviewInclude,
    });
  }
}
