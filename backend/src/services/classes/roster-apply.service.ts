import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CLOCK, type Clock } from '../../config/clock';
import { isUniqueViolation, PrismaService } from '../../config/prisma.service';
import type { Prisma, User } from '../../generated/prisma/client';
import {
  ROSTER_APPLIED,
  sectionKey,
  type RosterAppliedEvent,
  type RosterDiff,
  type RosterRow,
} from '../../models/roster.model';
import { conflict, errorMessage, forbidden, notFound } from '../../utils/errors';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const DEFAULT_DEPARTMENT = { code: 'CHUA_PHAN', name: 'Chưa phân khoa' };

/** Bước 2 của nhập danh sách lớp: ghi bản xem trước vào cơ sở dữ liệu trong một giao dịch, mỗi bản đúng một lần. */
@Injectable()
export class RosterApplyService {
  private readonly logger = new Logger(RosterApplyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async applyRoster(importId: string, actorId: string): Promise<void> {
    const preview = await this.prisma.rosterImport.findUnique({ where: { id: importId } });
    if (!preview) throw notFound('Không tìm thấy bản xem trước này.');
    const actor = await this.users.findById(actorId);
    if (!actor || (preview.uploaderId !== actorId && actor.role !== 'ADMIN')) {
      throw forbidden('Chỉ người tải tệp lên hoặc quản trị viên mới được áp dụng bản xem trước này.');
    }
    if (preview.appliedAt) throw conflict('Bản xem trước này đã được áp dụng.');

    const diff = preview.diff as unknown as RosterDiff;
    const sectionIds = await this.save(importId, diff).catch((e: unknown) => {
      throw isUniqueViolation(e) ? conflict('Dữ liệu đã thay đổi kể từ lúc xem trước, hãy tải tệp lên lại') : e;
    });
    await this.safety.audit(actorId, 'roster.apply', 'RosterImport', importId, {
      sections: sectionIds.length,
      added: diff.added.length,
      removed: diff.removed.length,
    });
    try {
      await this.events.emitAsync(ROSTER_APPLIED, {
        importId,
        sectionIds,
        removed: diff.removed,
      } satisfies RosterAppliedEvent);
    } catch (e) {
      this.logger.error(`Xử lý ${ROSTER_APPLIED} lỗi: ${errorMessage(e)}`);
    }
  }

  /** Ghi mọi thay đổi trong một giao dịch, trả về id các lớp trong tệp. */
  private save(importId: string, diff: RosterDiff): Promise<string[]> {
    return this.prisma.$transaction(
      async (tx) => {
        const claimed = await tx.rosterImport.updateMany({
          where: { id: importId, appliedAt: null },
          data: { appliedAt: this.clock.now() },
        });
        if (claimed.count === 0) throw conflict('Bản xem trước này đã được áp dụng.');

        const sectionIds = await this.saveSections(tx, diff);
        await this.saveEnrollments(tx, diff.rows, sectionIds);
        for (const r of diff.removed) {
          await tx.enrollment.updateMany({
            where: { userId: r.userId, sectionId: r.sectionId },
            data: { status: 'WITHDRAWN', isLeader: false },
          });
        }
        return [...sectionIds.values()];
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  /** Tạo môn học và lớp còn thiếu. Trả về id lớp theo `sectionKey`. */
  private async saveSections(
    tx: Prisma.TransactionClient,
    { sections, semesterId }: RosterDiff,
  ): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const s of sections) {
      const lecturer = await this.users.findByEmail(s.lecturerEmail);
      if (!lecturer) throw conflict(`Giảng viên ${s.lecturerEmail} không còn trong hệ thống.`);
      let course = await tx.course.findUnique({ where: { code: s.courseCode } });
      if (!course) {
        const departmentId =
          lecturer.departmentId ??
          (await this.users.ensureDepartment(DEFAULT_DEPARTMENT.code, DEFAULT_DEPARTMENT.name, tx)).id;
        course = await tx.course.create({ data: { code: s.courseCode, name: s.courseName, departmentId } });
      }
      const section = await tx.classSection.upsert({
        where: { courseId_semesterId_code: { courseId: course.id, semesterId, code: s.code } },
        update: {},
        create: { courseId: course.id, semesterId, code: s.code, lecturerId: lecturer.id },
      });
      ids.set(sectionKey({ courseCode: s.courseCode, sectionCode: s.code }), section.id);
    }
    return ids;
  }

  /** Tạo tài khoản còn thiếu và ghi danh từng sinh viên vào lớp. */
  private async saveEnrollments(
    tx: Prisma.TransactionClient,
    rows: RosterRow[],
    sectionIds: Map<string, string>,
  ): Promise<void> {
    const accounts = new Map<string, User>();
    for (const r of rows) {
      const user = accounts.get(r.email) ?? (await this.ensureStudent(tx, r));
      accounts.set(r.email, user);
      const sectionId = sectionIds.get(sectionKey(r))!;
      await tx.enrollment.upsert({
        where: { userId_sectionId: { userId: user.id, sectionId } },
        update: { status: 'ACTIVE' },
        create: { userId: user.id, sectionId },
      });
    }
  }

  private async ensureStudent(tx: Prisma.TransactionClient, r: RosterRow): Promise<User> {
    const user = await this.users.findByEmail(r.email);
    if (user) return user.studentCode ? user : this.users.setStudentCode(user.id, r.studentCode, tx);
    const lecturer = await this.users.findByEmail(r.lecturerEmail);
    return this.users.createStudent(
      { email: r.email, name: r.name, studentCode: r.studentCode, departmentId: lecturer?.departmentId },
      tx,
    );
  }
}
