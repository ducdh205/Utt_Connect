import { Inject, Injectable } from '@nestjs/common';
import { compareVnName } from '@utt/shared';
import { AUDIT, type AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import type { SectionRelations } from '../users/section-relations';

const ACTIVE = 'ACTIVE' as const;

@Injectable()
export class ClassesService implements SectionRelations {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(AUDIT) private readonly audit: AuditPort,
  ) {}

  /** Học kỳ đang mở: startDate ≤ bây giờ ≤ endDate. Không có thì 409. */
  async activeSemester() {
    const now = this.clock.now();
    const semester = await this.prisma.semester.findFirst({
      where: { startDate: { lte: now }, endDate: { gte: now } },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    });
    if (!semester) throw new AppError(409, 'CONFLICT', 'Hiện chưa có học kỳ nào đang mở, hãy tạo học kỳ trước khi nhập danh sách lớp.');
    return semester;
  }

  /** Thành viên = sinh viên có Enrollment ACTIVE. Giảng viên không phải thành viên (dùng isSectionLecturer). */
  /** Số lớp học phần chưa lưu trữ (thống kê quản trị). */
  countOpenSections(): Promise<number> {
    return this.prisma.classSection.count({ where: { status: { not: 'ARCHIVED' } } });
  }

  async isSectionMember(userId: string, sectionId: string): Promise<boolean> {
    return (await this.prisma.enrollment.count({ where: { userId, sectionId, status: ACTIVE } })) > 0;
  }

  async isSectionLecturer(userId: string, sectionId: string): Promise<boolean> {
    return (await this.prisma.classSection.count({ where: { id: sectionId, lecturerId: userId } })) > 0;
  }

  /** Lớp trưởng: Enrollment ACTIVE có isLeader. */
  async isSectionLeader(userId: string, sectionId: string): Promise<boolean> {
    return (await this.prisma.enrollment.count({ where: { userId, sectionId, status: ACTIVE, isLeader: true } })) > 0;
  }

  /** Id các lớp mà người này là giảng viên hoặc lớp trưởng (quyền ghim tin). */
  async listManagedSectionIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.classSection.findMany({
      where: { OR: [{ lecturerId: userId }, { enrollments: { some: { userId, status: ACTIVE, isLeader: true } } }] },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** Giảng viên của ít nhất một lớp thuộc môn này. */
  async isCourseLecturer(userId: string, courseId: string): Promise<boolean> {
    return (await this.prisma.classSection.count({ where: { courseId, lecturerId: userId } })) > 0;
  }

  /** Đã học xong môn: có Enrollment ACTIVE ở một lớp ARCHIVED của môn. */
  async hasCompletedCourse(userId: string, courseId: string): Promise<boolean> {
    return (await this.prisma.enrollment.count({ where: { userId, status: ACTIVE, section: { courseId, status: 'ARCHIVED' } } })) > 0;
  }

  /** Mã người dùng của sinh viên ACTIVE (không gồm giảng viên). */
  async listActiveStudentIds(sectionId: string): Promise<string[]> {
    const rows = await this.prisma.enrollment.findMany({ where: { sectionId, status: ACTIVE }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  /** Mã môn của lớp; null nếu không có lớp. */
  async courseIdOfSection(sectionId: string): Promise<string | null> {
    return (await this.prisma.classSection.findUnique({ where: { id: sectionId }, select: { courseId: true } }))?.courseId ?? null;
  }

  /** Môn học (id, code, name). 404 nếu không có. */
  async getCourse(courseId: string): Promise<{ id: string; code: string; name: string }> {
    const c = await this.prisma.course.findUnique({ where: { id: courseId }, select: { id: true, code: true, name: true } });
    if (!c) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy môn học này.');
    return c;
  }

  /** Thông tin tóm tắt của lớp (dùng đặt tên hội thoại). 404 nếu không có. */
  async getSectionBrief(sectionId: string) {
    const s = await this.prisma.classSection.findUnique({
      where: { id: sectionId },
      select: { id: true, code: true, status: true, lecturerId: true, closingAt: true, archivedAt: true, course: { select: { code: true, name: true } } },
    });
    if (!s) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy lớp học phần này.');
    return { id: s.id, code: s.code, status: s.status, lecturerId: s.lecturerId, closingAt: s.closingAt, archivedAt: s.archivedAt, courseCode: s.course.code, courseName: s.course.name };
  }

  /** Mã người dùng của sinh viên ACTIVE và giảng viên của lớp (không trùng). */
  async listParticipantIds(sectionId: string): Promise<string[]> {
    const s = await this.prisma.classSection.findUnique({
      where: { id: sectionId },
      select: { lecturerId: true, enrollments: { where: { status: ACTIVE }, select: { userId: true } } },
    });
    if (!s) return [];
    return [...new Set([s.lecturerId, ...s.enrollments.map((e) => e.userId)])];
  }

  /** Người (sinh viên ACTIVE và giảng viên) thuộc các lớp có mã lớp học phần hoặc mã môn khớp q (không phân biệt hoa thường). */
  async listUserIdsBySectionCode(q: string): Promise<string[]> {
    const sections = await this.prisma.classSection.findMany({
      where: {
        OR: [{ code: { equals: q, mode: 'insensitive' } }, { course: { code: { equals: q, mode: 'insensitive' } } }],
      },
      select: { lecturerId: true, enrollments: { where: { status: ACTIVE }, select: { userId: true } } },
      take: 50,
    });
    return [...new Set(sections.flatMap((s) => [s.lecturerId, ...s.enrollments.map((e) => e.userId)]))];
  }

  /** Cùng là thành viên ACTIVE của một lớp, hoặc một người là giảng viên lớp và người kia là thành viên ACTIVE. */
  async sharesSection(a: string, b: string): Promise<boolean> {
    const member = (userId: string) => ({ enrollments: { some: { userId, status: ACTIVE } } });
    const count = await this.prisma.classSection.count({
      where: {
        OR: [{ AND: [member(a), member(b)] }, { lecturerId: a, ...member(b) }, { lecturerId: b, ...member(a) }],
      },
    });
    return count > 0;
  }

  async teachesStudent(lecturerId: string, studentId: string): Promise<boolean> {
    const count = await this.prisma.classSection.count({
      where: { lecturerId, enrollments: { some: { userId: studentId, status: ACTIVE } } },
    });
    return count > 0;
  }

  private static readonly SUMMARY = {
    course: { select: { id: true, code: true, name: true } },
    semester: { select: { id: true, name: true } },
    lecturer: { select: { id: true, name: true } },
    _count: { select: { enrollments: { where: { status: ACTIVE } } } },
  } as const;

  /** Id mọi lớp học phần (để đồng bộ hội thoại lớp cho dữ liệu seed). */
  async listAllSectionIds(): Promise<string[]> {
    return (await this.prisma.classSection.findMany({ select: { id: true } })).map((s) => s.id);
  }

  /** Lớp tôi học (ACTIVE) hoặc tôi dạy. */
  async listMySections(userId: string) {
    const rows = await this.prisma.classSection.findMany({
      where: { OR: [{ lecturerId: userId }, { enrollments: { some: { userId, status: ACTIVE } } }] },
      include: { ...ClassesService.SUMMARY, enrollments: { where: { userId, status: ACTIVE }, select: { isLeader: true } } },
      orderBy: [{ semester: { startDate: 'desc' } }, { course: { code: 'asc' } }, { code: 'asc' }],
    });
    return {
      items: rows.map((s) => ({
        id: s.id,
        code: s.code,
        status: s.status,
        course: s.course,
        semester: s.semester,
        lecturer: s.lecturer,
        studentCount: s._count.enrollments,
        isLecturer: s.lecturerId === userId,
        isLeader: s.enrollments[0]?.isLeader ?? false,
      })),
      nextCursor: null,
    };
  }

  /** Chi tiết lớp kèm danh sách thành viên ACTIVE. Việc kiểm tra ai được xem do controller làm. */
  async getSection(id: string) {
    const s = await this.prisma.classSection.findUnique({
      where: { id },
      include: {
        ...ClassesService.SUMMARY,
        enrollments: {
          where: { status: ACTIVE },
          select: { isLeader: true, user: { select: { id: true, name: true, studentCode: true } } },
        },
      },
    });
    if (!s) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy lớp học phần này.');
    return {
      id: s.id,
      code: s.code,
      status: s.status,
      closingAt: s.closingAt,
      archivedAt: s.archivedAt,
      course: s.course,
      semester: s.semester,
      lecturer: s.lecturer,
      studentCount: s._count.enrollments,
      // Sắp trong bộ nhớ theo vnSortKey: danh sách lớp nhỏ (vài chục đến vài trăm), không cần thêm cột.
      members: s.enrollments
        .map((e) => ({ ...e.user, isLeader: e.isLeader }))
        .sort((a, b) => compareVnName(a.name, b.name)),
    };
  }

  /** Người được phép xem lớp: thành viên, giảng viên lớp, hoặc ADMIN/MODERATOR. */
  async canViewSection(userId: string, role: string, sectionId: string): Promise<boolean> {
    if (role === 'ADMIN' || role === 'MODERATOR') return true;
    return (await this.isSectionLecturer(userId, sectionId)) || (await this.isSectionMember(userId, sectionId));
  }

  /** Giảng viên của lớp hoặc ADMIN (actorRole) được gán lớp trưởng. */
  async setLeader(actorId: string, sectionId: string, userId: string, isLeader: boolean, actorRole?: string): Promise<void> {
    if (actorRole !== 'ADMIN' && !(await this.isSectionLecturer(actorId, sectionId))) {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của lớp hoặc quản trị viên mới được gán lớp trưởng.');
    }
    const updated = await this.prisma.enrollment.updateMany({
      where: { sectionId, userId, status: ACTIVE },
      data: { isLeader },
    });
    if (updated.count === 0) throw new AppError(404, 'NOT_FOUND', 'Sinh viên này không thuộc lớp.');
    await this.audit.audit(actorId, 'section.leader', 'ClassSection', sectionId, { userId, isLeader });
  }
}
