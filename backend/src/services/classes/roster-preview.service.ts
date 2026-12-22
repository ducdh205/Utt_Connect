import { Injectable } from '@nestjs/common';
import { compareVnName } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import type { Prisma, User } from '../../generated/prisma/client';
import {
  type ParsedRoster,
  type RosterDiff,
  type RosterPreview,
  type RosterRow,
  type RosterRowError,
  sectionKey,
} from '../../models/roster.model';
import { forbidden } from '../../utils/errors';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';
import { parseRoster } from './roster.parser';

/** Các dòng của một lớp trong tệp. */
interface SectionRows {
  courseCode: string;
  courseName: string;
  code: string;
  lecturerEmail: string;
  rows: RosterRow[];
}

/** Bước 1 của nhập danh sách lớp: đọc tệp Excel, kiểm từng dòng, so với dữ liệu hiện có và lưu bản xem trước. */
@Injectable()
export class RosterPreviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly classes: ClassesService,
  ) {}

  async previewRoster(file: Buffer, uploaderId: string): Promise<RosterPreview> {
    const uploader = await this.users.findById(uploaderId);
    if (uploader?.role !== 'ADMIN' && uploader?.role !== 'LECTURER') {
      throw forbidden('Chỉ quản trị viên hoặc giảng viên mới được nhập danh sách lớp.');
    }
    const semester = await this.classes.activeSemester();
    const parsed = await parseRoster(file);
    if (uploader.role === 'LECTURER' && parsed.rows.some((r) => r.lecturerEmail !== uploader.email)) {
      throw forbidden('Giảng viên chỉ được nhập danh sách của lớp mình dạy (cột Email GV phải là email của bạn).');
    }

    const { rows, errors } = await this.validateRows(parsed.rows, semester.id);
    const changes = await this.compareWithCurrent(rows, parsed.invalid, semester.id);
    const diff: RosterDiff = {
      semesterId: semester.id,
      rows,
      errors: [...parsed.errors, ...errors].sort((a, b) => a.row - b.row),
      ...changes,
    };
    const saved = await this.prisma.rosterImport.create({
      data: { uploaderId, diff: diff as unknown as Prisma.InputJsonValue },
    });
    return { importId: saved.id, errors: diff.errors, ...changes };
  }

  /** So từng lớp trong tệp với lớp đang có: ai được thêm, ai bị rút, lớp nào là lớp mới. */
  private async compareWithCurrent(rows: RosterRow[], invalidRows: ParsedRoster['invalid'], semesterId: string) {
    const added: RosterRow[] = [];
    const removedDetails: RosterPreview['removedDetails'] = [];
    const sections: RosterPreview['sections'] = [];

    for (const { rows: sectionRows, ...summary } of groupBySection(rows)) {
      const existing = await this.findSection(summary.courseCode, summary.code, semesterId);
      sections.push({ ...summary, studentCount: sectionRows.length, isNew: !existing });

      const students = existing ? await this.users.findByIds(await this.classes.listActiveStudentIds(existing.id)) : [];
      const enrolled = new Set(students.map((u) => u.email));
      added.push(...sectionRows.filter((r) => !enrolled.has(r.email)));

      // Sinh viên có dòng lỗi vẫn tính là "có trong tệp" để không bị rút nhầm khỏi lớp.
      const badRows = invalidRows.filter((r) => r.courseCode === summary.courseCode && r.sectionCode === summary.code);
      const inFile = new Set([...sectionRows, ...badRows].map((r) => r.email));
      for (const u of students) {
        if (inFile.has(u.email)) continue;
        removedDetails.push({
          userId: u.id,
          sectionId: existing!.id,
          name: u.name,
          studentCode: u.studentCode,
          courseCode: summary.courseCode,
          sectionCode: summary.code,
        });
      }
    }
    return {
      added: added.sort((a, b) => compareVnName(a.name, b.name)),
      removed: removedDetails.map(({ userId, sectionId }) => ({ userId, sectionId })),
      sections,
      removedDetails: removedDetails.sort((a, b) => compareVnName(a.name, b.name)),
    };
  }

  /** Kiểm từng dòng với dữ liệu hiện có và với các dòng trước nó; trả các dòng hợp lệ (bỏ dòng trùng) và danh sách lỗi. */
  private async validateRows(
    rows: RosterRow[],
    semesterId: string,
  ): Promise<{ rows: RosterRow[]; errors: RosterRowError[] }> {
    const accepted: RosterRow[] = [];
    const errors: RosterRowError[] = [];
    const firstRowOf = new Map<string, number>();
    const lecturerOfNewSection = new Map<string, string>();
    const emailOfCode = new Map<string, string>();
    const codeOfEmail = new Map<string, string>();
    const accounts = new Map<string, User | null>();
    const findAccount = async (email: string) => {
      if (!accounts.has(email)) accounts.set(email, await this.users.findByEmail(email));
      return accounts.get(email) ?? null;
    };

    for (const r of rows) {
      const lecturer = await findAccount(r.lecturerEmail);
      const student = await findAccount(r.email);
      const section = await this.findSection(r.courseCode, r.sectionCode, semesterId);
      const problems: string[] = [];

      if (lecturer?.role !== 'LECTURER')
        problems.push(`Email GV ${r.lecturerEmail} chưa có tài khoản giảng viên trong hệ thống`);
      problems.push(...(await this.checkStudent(r, student)));
      if ((emailOfCode.get(r.studentCode) ?? r.email) !== r.email)
        problems.push(`Mã SV ${r.studentCode} bị dùng cho hai email khác nhau trong tệp`);
      if ((codeOfEmail.get(r.email) ?? r.studentCode) !== r.studentCode)
        problems.push(`Email ${r.email} bị gán hai Mã SV khác nhau trong tệp`);
      if (!r.courseName && !section && !(await this.prisma.course.findUnique({ where: { code: r.courseCode } }))) {
        problems.push(`Thiếu Tên môn (môn ${r.courseCode} chưa có trong hệ thống)`);
      }
      if (lecturer && section && section.lecturerId !== lecturer.id)
        problems.push('Email GV khác với giảng viên đang phụ trách lớp này');
      if (lecturer && !section) {
        const first = lecturerOfNewSection.get(sectionKey(r)) ?? r.lecturerEmail;
        if (first !== r.lecturerEmail) problems.push('Email GV khác với các dòng trước của cùng lớp');
        else lecturerOfNewSection.set(sectionKey(r), first);
      }
      if (problems.length) {
        errors.push({ row: r.row, message: problems.join('; ') });
        continue;
      }

      emailOfCode.set(r.studentCode, r.email);
      codeOfEmail.set(r.email, r.studentCode);
      const key = `${r.email}\u0000${sectionKey(r)}`;
      const firstRow = firstRowOf.get(key);
      if (firstRow !== undefined) {
        errors.push({ row: r.row, message: `Dòng trùng với dòng ${firstRow}, đã bỏ qua` });
        continue;
      }
      firstRowOf.set(key, r.row);
      accepted.push(r);
    }
    return { rows: accepted, errors };
  }

  /** Lỗi khi email hoặc mã SV của dòng không khớp với tài khoản đang có. */
  private async checkStudent(r: RosterRow, student: User | null): Promise<string[]> {
    if (student && student.role !== 'STUDENT') return [`Email ${r.email} thuộc tài khoản không phải sinh viên`];
    if (student?.studentCode) {
      return student.studentCode === r.studentCode
        ? []
        : [`Mã SV không khớp với tài khoản ${r.email} (đang là ${student.studentCode})`];
    }
    const owner = await this.users.findByStudentCode(r.studentCode);
    return owner && owner.email !== r.email ? [`Mã SV ${r.studentCode} đã thuộc về email khác`] : [];
  }

  private findSection(courseCode: string, sectionCode: string, semesterId: string) {
    return this.prisma.classSection.findFirst({
      where: { code: sectionCode, semesterId, course: { code: courseCode } },
    });
  }
}

/** Gom các dòng theo lớp, giữ thứ tự xuất hiện; tên môn lấy từ dòng đầu tiên có ghi. */
function groupBySection(rows: RosterRow[]): SectionRows[] {
  const groups = new Map<string, SectionRows>();
  for (const r of rows) {
    const group = groups.get(sectionKey(r)) ?? {
      courseCode: r.courseCode,
      courseName: '',
      code: r.sectionCode,
      lecturerEmail: r.lecturerEmail,
      rows: [],
    };
    group.courseName ||= r.courseName;
    group.rows.push(r);
    groups.set(sectionKey(r), group);
  }
  return [...groups.values()];
}
