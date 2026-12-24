import { Inject, Injectable } from '@nestjs/common';
import { compareVnName, isStaff } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { unique } from '../../utils/collections';
import { conflict, forbidden, invalid, notFound } from '../../utils/errors';
import { containsPattern } from '../../utils/text';
import { isStorable, parseSearch } from '../../utils/validation';
import { SafetyService } from '../moderation/safety.service';

const ACTIVE = 'ACTIVE' as const;

/** Số môn tối đa một lần tìm. */
const COURSE_LIMIT = 20;

const SECTION_SUMMARY = {
  course: { select: { id: true, code: true, name: true } },
  semester: { select: { id: true, name: true } },
  lecturer: { select: { id: true, name: true } },
  _count: { select: { enrollments: { where: { status: ACTIVE } } } },
} as const;

/** Lớp học phần: ai học, ai dạy, ai là lớp trưởng; danh sách và chi tiết lớp. */
@Injectable()
export class ClassesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly safety: SafetyService,
  ) {}

  /** Học kỳ đang mở: startDate ≤ bây giờ ≤ endDate. Không có thì 409. */
  async activeSemester() {
    const now = this.clock.now();
    const semester = await this.prisma.semester.findFirst({
      where: { startDate: { lte: now }, endDate: { gte: now } },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
    });
    if (!semester) throw conflict('Hiện chưa có học kỳ nào đang mở, hãy tạo học kỳ trước khi nhập danh sách lớp.');
    return semester;
  }

  /** Số lớp học phần chưa lưu trữ (thống kê quản trị). */
  countOpenSections(): Promise<number> {
    return this.prisma.classSection.count({ where: { status: { not: 'ARCHIVED' } } });
  }

  /** Thành viên = sinh viên có Enrollment ACTIVE. Giảng viên không phải thành viên (dùng isSectionLecturer). */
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
    return (
      (await this.prisma.enrollment.count({
        where: { userId, status: ACTIVE, section: { courseId, status: 'ARCHIVED' } },
      })) > 0
    );
  }

  /** Id của sinh viên ACTIVE (không gồm giảng viên). */
  async listActiveStudentIds(sectionId: string): Promise<string[]> {
    const rows = await this.prisma.enrollment.findMany({
      where: { sectionId, status: ACTIVE },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  /** Mã môn của lớp; null nếu không có lớp. */
  async courseIdOfSection(sectionId: string): Promise<string | null> {
    return (
      (await this.prisma.classSection.findUnique({ where: { id: sectionId }, select: { courseId: true } }))?.courseId ??
      null
    );
  }

  /** Môn học (id, code, name). 404 nếu không có. */
  async getCourse(courseId: string): Promise<{ id: string; code: string; name: string }> {
    const c = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, code: true, name: true },
    });
    if (!c) throw notFound('Không tìm thấy môn học này.');
    return c;
  }

  /** Tìm trong mọi môn theo mã hoặc tên, không dấu, xếp theo mã; `q` trống thì là các môn đầu tiên. */
  async searchCourses(q: unknown): Promise<{ id: string; code: string; name: string }[]> {
    return this.prisma.$queryRaw`
      SELECT c."id", c."code", c."name" FROM "Course" c
      WHERE replace(unaccent(lower(c."code" || ' ' || c."name")), 'đ', 'd') LIKE ${containsPattern(parseSearch(q))}
      ORDER BY c."code" LIMIT ${COURSE_LIMIT}`;
  }

  /** Mã môn người dùng chọn cho bài đăng; để trống thì null, không tồn tại thì 422. */
  async findCourseId(value: unknown): Promise<string | null> {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !isStorable(value)) throw invalid('Môn học không hợp lệ.');
    const course = await this.prisma.course.findUnique({ where: { id: value }, select: { id: true } });
    if (!course) throw invalid('Không còn môn này. Hãy chọn môn khác hoặc để trống.');
    return course.id;
  }

  /** Thông tin tóm tắt của lớp (dùng đặt tên hội thoại). 404 nếu không có. */
  async getSectionBrief(sectionId: string) {
    const s = await this.prisma.classSection.findUnique({
      where: { id: sectionId },
      select: {
        id: true,
        code: true,
        status: true,
        lecturerId: true,
        closingAt: true,
        archivedAt: true,
        course: { select: { code: true, name: true } },
      },
    });
    if (!s) throw notFound('Không tìm thấy lớp học phần này.');
    const { course, ...section } = s;
    return { ...section, courseCode: course.code, courseName: course.name };
  }

  /** 409 nếu lớp đã lưu trữ. */
  async assertNotArchived(sectionId: string): Promise<void> {
    if ((await this.getSectionBrief(sectionId)).status === 'ARCHIVED') throw conflict('Lớp đã lưu trữ, chỉ đọc.');
  }

  /** Id của sinh viên ACTIVE và giảng viên của lớp (không trùng). */
  async listParticipantIds(sectionId: string): Promise<string[]> {
    const s = await this.prisma.classSection.findUnique({
      where: { id: sectionId },
      select: { lecturerId: true, enrollments: { where: { status: ACTIVE }, select: { userId: true } } },
    });
    if (!s) return [];
    return unique([s.lecturerId, ...s.enrollments.map((e) => e.userId)]);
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
    return unique(sections.flatMap((s) => [s.lecturerId, ...s.enrollments.map((e) => e.userId)]));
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

  /** Id mọi lớp học phần (để đồng bộ hội thoại lớp cho dữ liệu seed). */
  async listAllSectionIds(): Promise<string[]> {
    return (await this.prisma.classSection.findMany({ select: { id: true } })).map((s) => s.id);
  }

  /** Lớp tôi học (ACTIVE) hoặc tôi dạy. */
  async listMySections(userId: string) {
    const rows = await this.prisma.classSection.findMany({
      where: { OR: [{ lecturerId: userId }, { enrollments: { some: { userId, status: ACTIVE } } }] },
      include: { ...SECTION_SUMMARY, enrollments: { where: { userId, status: ACTIVE }, select: { isLeader: true } } },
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
        ...SECTION_SUMMARY,
        enrollments: {
          where: { status: ACTIVE },
          select: { isLeader: true, user: { select: { id: true, name: true, studentCode: true } } },
        },
      },
    });
    if (!s) throw notFound('Không tìm thấy lớp học phần này.');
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
  async assertCanView(user: { id: string; role: string }, sectionId: string): Promise<void> {
    const allowed =
      isStaff(user.role) ||
      (await this.isSectionLecturer(user.id, sectionId)) ||
      (await this.isSectionMember(user.id, sectionId));
    if (!allowed) throw forbidden('Bạn không thuộc lớp học phần này.');
  }

  /** Giảng viên của lớp hoặc ADMIN (actorRole) được gán lớp trưởng. */
  async setLeader(
    actorId: string,
    sectionId: string,
    userId: string,
    isLeader: boolean,
    actorRole?: string,
  ): Promise<void> {
    if (actorRole !== 'ADMIN' && !(await this.isSectionLecturer(actorId, sectionId))) {
      throw forbidden('Chỉ giảng viên của lớp hoặc quản trị viên mới được gán lớp trưởng.');
    }
    const updated = await this.prisma.enrollment.updateMany({
      where: { sectionId, userId, status: ACTIVE },
      data: { isLeader },
    });
    if (updated.count === 0) throw notFound('Sinh viên này không thuộc lớp.');
    await this.safety.audit(actorId, 'section.leader', 'ClassSection', sectionId, { userId, isLeader });
  }
}
