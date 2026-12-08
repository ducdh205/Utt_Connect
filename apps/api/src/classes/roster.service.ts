import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { vnSortKey } from '@utt/shared';
import { AUDIT, type AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import type { Prisma, User } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';
import { parseRoster, type RosterRow, type RosterRowError } from './roster.parser';

export const ROSTER_APPLIED = 'roster.applied';
export interface RosterAppliedEvent {
  importId: string;
  sectionIds: string[];
  removed: { userId: string; sectionId: string }[];
}

export interface RosterSectionSummary {
  courseCode: string;
  courseName: string;
  code: string;
  lecturerEmail: string;
  studentCount: number;
  isNew: boolean;
}

export interface RosterRemovedDetail {
  userId: string;
  sectionId: string;
  name: string;
  studentCode: string | null;
  courseCode: string;
  sectionCode: string;
}

export interface RosterPreview {
  importId: string;
  added: RosterRow[];
  removed: { userId: string; sectionId: string }[];
  errors: RosterRowError[];
  sections: RosterSectionSummary[];
  removedDetails: RosterRemovedDetail[];
}

/** Nội dung lưu trong RosterImport.diff: bản xem trước cộng các dòng hợp lệ để áp dụng. */
interface StoredDiff extends Omit<RosterPreview, 'importId'> {
  semesterId: string;
  rows: RosterRow[];
}

const SEP = '\u0000';
const sectionKey = (courseCode: string, sectionCode: string) => `${courseCode}${SEP}${sectionCode}`;
const DEFAULT_DEPARTMENT = { code: 'CHUA_PHAN', name: 'Chưa phân khoa' };

@Injectable()
export class RosterService {
  private readonly logger = new Logger(RosterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly classes: ClassesService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(AUDIT) private readonly audit: AuditPort,
  ) {}

  async previewRoster(file: Buffer, uploaderId: string): Promise<RosterPreview> {
    const uploader = await this.users.findById(uploaderId);
    if (!uploader || (uploader.role !== 'ADMIN' && uploader.role !== 'LECTURER')) {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ quản trị viên hoặc giảng viên mới được nhập danh sách lớp.');
    }
    const semester = await this.classes.activeSemester();
    const parsed = await parseRoster(file);
    if (uploader.role === 'LECTURER' && parsed.rows.some((r) => r.lecturerEmail !== uploader.email)) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Giảng viên chỉ được nhập danh sách của lớp mình dạy (cột Email GV phải là email của bạn).',
      );
    }

    const errors = [...parsed.errors];
    const accepted = await this.validateRows(parsed.rows, semester.id, errors);
    errors.sort((a, b) => a.row - b.row);

    const groups = new Map<string, { courseCode: string; courseName: string; code: string; lecturerEmail: string; rows: RosterRow[] }>();
    for (const r of accepted) {
      const k = sectionKey(r.courseCode, r.sectionCode);
      const g = groups.get(k) ?? { courseCode: r.courseCode, courseName: r.courseName, code: r.sectionCode, lecturerEmail: r.lecturerEmail, rows: [] };
      if (!g.courseName) g.courseName = r.courseName;
      g.rows.push(r);
      groups.set(k, g);
    }
    // Sinh viên có dòng lỗi vẫn tính là "có trong tệp" để không bị rút nhầm khỏi lớp.
    const keepEmails = new Map<string, Set<string>>();
    for (const inv of parsed.invalid) {
      const k = sectionKey(inv.courseCode, inv.sectionCode);
      keepEmails.set(k, (keepEmails.get(k) ?? new Set()).add(inv.email));
    }

    const added: RosterRow[] = [];
    const removed: { userId: string; sectionId: string }[] = [];
    const removedDetails: RosterRemovedDetail[] = [];
    const sections: RosterSectionSummary[] = [];

    for (const [k, g] of groups) {
      const existing = await this.findSection(g.courseCode, g.code, semester.id);
      sections.push({
        courseCode: g.courseCode,
        courseName: g.courseName,
        code: g.code,
        lecturerEmail: g.lecturerEmail,
        studentCount: g.rows.length,
        isNew: !existing,
      });
      const active = existing
        ? await this.prisma.enrollment.findMany({ where: { sectionId: existing.id, status: 'ACTIVE' }, select: { userId: true } })
        : [];
      const activeUsers = await this.users.findByIds(active.map((a) => a.userId));
      const activeIds = new Set(activeUsers.map((u) => u.id));
      const inFile = new Set(g.rows.map((r) => r.email));

      for (const r of g.rows) {
        const user = await this.users.findByEmail(r.email);
        if (!user || !activeIds.has(user.id)) added.push(r);
      }
      for (const u of activeUsers) {
        if (inFile.has(u.email) || keepEmails.get(k)?.has(u.email)) continue;
        removed.push({ userId: u.id, sectionId: existing!.id });
        removedDetails.push({
          userId: u.id,
          sectionId: existing!.id,
          name: u.name,
          studentCode: u.studentCode,
          courseCode: g.courseCode,
          sectionCode: g.code,
        });
      }
    }

    const diff: StoredDiff = { semesterId: semester.id, rows: accepted, added, removed, errors, sections, removedDetails };
    const row = await this.prisma.rosterImport.create({ data: { uploaderId, diff: diff as unknown as Prisma.InputJsonValue } });
    const byName = (a: { name: string }, b: { name: string }) => {
      const ka = vnSortKey(a.name);
      const kb = vnSortKey(b.name);
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    };
    added.sort(byName);
    removedDetails.sort(byName);
    return { importId: row.id, added, removed, errors, sections, removedDetails };
  }

  /** Kiểm tra từng dòng với dữ liệu hiện có; trả các dòng hợp lệ (bỏ dòng trùng), lỗi ghi vào `errors`. */
  private async validateRows(rows: RosterRow[], semesterId: string, errors: RosterRowError[]): Promise<RosterRow[]> {
    const accepted: RosterRow[] = [];
    const seen = new Map<string, number>();
    const newSectionLecturer = new Map<string, string>();
    const emailOfCode = new Map<string, string>();
    const codeOfEmail = new Map<string, string>();
    const userCache = new Map<string, User | null>();
    const lookup = async (email: string) => {
      if (!userCache.has(email)) userCache.set(email, await this.users.findByEmail(email));
      return userCache.get(email)!;
    };

    for (const r of rows) {
      const problems: string[] = [];
      const k = sectionKey(r.courseCode, r.sectionCode);

      const lecturer = await lookup(r.lecturerEmail);
      if (!lecturer || lecturer.role !== 'LECTURER') {
        problems.push(`Email GV ${r.lecturerEmail} chưa có tài khoản giảng viên trong hệ thống`);
      }

      const student = await lookup(r.email);
      if (student) {
        if (student.role !== 'STUDENT') problems.push(`Email ${r.email} thuộc tài khoản không phải sinh viên`);
        else if (student.studentCode && student.studentCode !== r.studentCode) {
          problems.push(`Mã SV không khớp với tài khoản ${r.email} (đang là ${student.studentCode})`);
        }
      }
      if (!student || (student.role === 'STUDENT' && !student.studentCode)) {
        const owner = await this.users.findByStudentCode(r.studentCode);
        if (owner && owner.email !== r.email) problems.push(`Mã SV ${r.studentCode} đã thuộc về email khác`);
      }
      const codeOwner = emailOfCode.get(r.studentCode);
      if (codeOwner && codeOwner !== r.email) problems.push(`Mã SV ${r.studentCode} bị dùng cho hai email khác nhau trong tệp`);
      const emailCode = codeOfEmail.get(r.email);
      if (emailCode && emailCode !== r.studentCode) problems.push(`Email ${r.email} bị gán hai Mã SV khác nhau trong tệp`);

      const section = await this.findSection(r.courseCode, r.sectionCode, semesterId);
      const course = section?.course ?? (await this.prisma.course.findUnique({ where: { code: r.courseCode } }));
      if (!course && !r.courseName) problems.push(`Thiếu Tên môn (môn ${r.courseCode} chưa có trong hệ thống)`);
      if (lecturer && section && section.lecturerId !== lecturer.id) {
        problems.push('Email GV khác với giảng viên đang phụ trách lớp này');
      }
      if (lecturer && !section) {
        const first = newSectionLecturer.get(k);
        if (first && first !== r.lecturerEmail) problems.push('Email GV khác với các dòng trước của cùng lớp');
        else newSectionLecturer.set(k, r.lecturerEmail);
      }

      if (problems.length) {
        errors.push({ row: r.row, message: problems.join('; ') });
        continue;
      }
      emailOfCode.set(r.studentCode, r.email);
      codeOfEmail.set(r.email, r.studentCode);
      const dupKey = `${r.email}${SEP}${k}`;
      const first = seen.get(dupKey);
      if (first !== undefined) {
        errors.push({ row: r.row, message: `Dòng trùng với dòng ${first}, đã bỏ qua` });
        continue;
      }
      seen.set(dupKey, r.row);
      accepted.push(r);
    }
    return accepted;
  }

  private findSection(courseCode: string, sectionCode: string, semesterId: string) {
    return this.prisma.classSection.findFirst({
      where: { code: sectionCode, semesterId, course: { code: courseCode } },
      include: { course: true },
    });
  }

  async applyRoster(importId: string, actorId: string): Promise<void> {
    const imp = await this.prisma.rosterImport.findUnique({ where: { id: importId } });
    if (!imp) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bản xem trước này.');
    const actor = await this.users.findById(actorId);
    if (!actor || (imp.uploaderId !== actorId && actor.role !== 'ADMIN')) {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ người tải tệp lên hoặc quản trị viên mới được áp dụng bản xem trước này.');
    }
    if (imp.appliedAt) throw new AppError(409, 'CONFLICT', 'Bản xem trước này đã được áp dụng.');
    const diff = imp.diff as unknown as StoredDiff;

    const sectionIds = await this.runApply(importId, diff);
    await this.finishApply(importId, actorId, diff, sectionIds);
  }

  private async runApply(importId: string, diff: StoredDiff): Promise<string[]> {
    try {
      return await this.applyInTransaction(importId, diff);
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'P2002') {
        throw new AppError(409, 'CONFLICT', 'Dữ liệu đã thay đổi kể từ lúc xem trước, hãy tải tệp lên lại');
      }
      throw e;
    }
  }

  private applyInTransaction(importId: string, diff: StoredDiff): Promise<string[]> {
    return this.prisma.$transaction(
      async (tx) => {
        const claimed = await tx.rosterImport.updateMany({
          where: { id: importId, appliedAt: null },
          data: { appliedAt: this.clock.now() },
        });
        if (claimed.count === 0) throw new AppError(409, 'CONFLICT', 'Bản xem trước này đã được áp dụng.');

        const touched: string[] = [];
        const sectionIdByKey = new Map<string, string>();
        const userByEmail = new Map<string, User>();

        for (const s of diff.sections) {
          const lecturer = await this.users.findByEmail(s.lecturerEmail);
          if (!lecturer) throw new AppError(409, 'CONFLICT', `Giảng viên ${s.lecturerEmail} không còn trong hệ thống.`);
          let course = await tx.course.findUnique({ where: { code: s.courseCode } });
          if (!course) {
            const departmentId =
              lecturer.departmentId ?? (await this.users.ensureDepartment(DEFAULT_DEPARTMENT.code, DEFAULT_DEPARTMENT.name, tx)).id;
            course = await tx.course.create({ data: { code: s.courseCode, name: s.courseName, departmentId } });
          }
          const section = await tx.classSection.upsert({
            where: { courseId_semesterId_code: { courseId: course.id, semesterId: diff.semesterId, code: s.code } },
            update: {},
            create: { courseId: course.id, semesterId: diff.semesterId, code: s.code, lecturerId: lecturer.id },
          });
          sectionIdByKey.set(sectionKey(s.courseCode, s.code), section.id);
          touched.push(section.id);
        }

        for (const r of diff.rows) {
          let user = userByEmail.get(r.email) ?? (await this.users.findByEmail(r.email));
          if (!user) {
            const lecturer = await this.users.findByEmail(r.lecturerEmail);
            user = await this.users.createStudent(
              { email: r.email, name: r.name, studentCode: r.studentCode, departmentId: lecturer?.departmentId },
              tx,
            );
          } else if (!user.studentCode) {
            user = await this.users.setStudentCode(user.id, r.studentCode, tx);
          }
          userByEmail.set(r.email, user);
          const sectionId = sectionIdByKey.get(sectionKey(r.courseCode, r.sectionCode))!;
          await tx.enrollment.upsert({
            where: { userId_sectionId: { userId: user.id, sectionId } },
            update: { status: 'ACTIVE' },
            create: { userId: user.id, sectionId },
          });
        }

        for (const r of diff.removed) {
          await tx.enrollment.updateMany({ where: { userId: r.userId, sectionId: r.sectionId }, data: { status: 'WITHDRAWN', isLeader: false } });
        }
        return touched;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  private async finishApply(importId: string, actorId: string, diff: StoredDiff, sectionIds: string[]): Promise<void> {
    await this.audit.audit(actorId, 'roster.apply', 'RosterImport', importId, {
      sections: sectionIds.length,
      added: diff.added.length,
      removed: diff.removed.length,
    });
    const event: RosterAppliedEvent = { importId, sectionIds, removed: diff.removed };
    try {
      await this.events.emitAsync(ROSTER_APPLIED, event);
    } catch (e) {
      this.logger.error(`Xử lý ${ROSTER_APPLIED} lỗi: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
