import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { notBlockedWith } from '../../models/block.model';
import { unique } from '../../utils/collections';
import { ClassesService } from '../classes/classes.service';

/**
 * Nơi duy nhất trả lời "đọc được câu hỏi, câu trả lời, kinh nghiệm môn của ai". Hai người chặn nhau thì không đọc được của
 * nhau, trừ giảng viên của chính môn đó: họ đọc được hết và ai cũng đọc được họ, vì là việc học.
 */
@Injectable()
export class CourseAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
  ) {}

  /** Điều kiện trên người viết. */
  async readableAuthors(viewerId: string, courseId: string): Promise<Prisma.UserWhereInput> {
    if (await this.classes.isCourseLecturer(viewerId, courseId)) return {};
    return { OR: [notBlockedWith(viewerId), { taughtSections: { some: { courseId } } }] };
  }

  /** Đọc được bài của tất cả những người này. */
  async canRead(viewerId: string, courseId: string, authorIds: string[]): Promise<boolean> {
    const ids = unique(authorIds);
    const where = { id: { in: ids }, AND: await this.readableAuthors(viewerId, courseId) };
    return (await this.prisma.user.count({ where })) === ids.length;
  }
}
