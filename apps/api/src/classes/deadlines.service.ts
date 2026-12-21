import { Inject, Injectable } from '@nestjs/common';
import type { DeadlineDto, DeadlineKind } from '@utt/shared';
import { z } from 'zod';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { parseInput } from '../common/validation';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';

const HOUR_MS = 3_600_000;
const REMIND_BEFORE_MS = 24 * HOUR_MS;
const VN_OFFSET_MS = 7 * HOUR_MS;
const DAY_MS = 24 * HOUR_MS;
const DATE_INVALID = 'Hạn nộp không hợp lệ.';

const createSchema = z.object({
  title: z.string({ error: 'Cần có tiêu đề.' }).transform((s) => s.normalize('NFC').trim()).pipe(z.string().min(1, 'Tiêu đề không được để trống.').max(200, 'Tiêu đề dài tối đa 200 ký tự.')),
  kind: z.enum(['SUBMISSION', 'EXAM'], { error: 'Loại phải là SUBMISSION hoặc EXAM.' }),
  dueAt: z
    .union([z.date(), z.string()], { error: DATE_INVALID })
    .transform((v) => new Date(v))
    .refine((d) => !Number.isNaN(d.getTime()), DATE_INVALID),
});
export type CreateDeadlineInput = z.input<typeof createSchema>;

const dateTimeVn = (d: Date) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

type Row = { id: string; sectionId: string; title: string; kind: DeadlineKind; dueAt: Date; section: { code: string; course: { name: string } } };
const toDto = (r: Row): DeadlineDto => ({
  id: r.id,
  sectionId: r.sectionId,
  title: r.title,
  kind: r.kind,
  dueAt: r.dueAt.toISOString(),
  courseName: r.section.course.name,
  sectionCode: r.section.code,
});
const INCLUDE = { section: { select: { code: true, course: { select: { name: true } } } } } as const;

/** Hạn nộp bài và lịch thi của lớp học phần, kèm nhắc trước 24 giờ. */
@Injectable()
export class DeadlinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Chỉ giảng viên của lớp (hoặc ADMIN) tạo hạn nộp; lớp ARCHIVED → 409. */
  async createDeadline(sectionId: string, actorId: string, input: CreateDeadlineInput): Promise<DeadlineDto> {
    const brief = await this.classes.getSectionBrief(sectionId);
    if (brief.lecturerId !== actorId && (await this.users.findById(actorId))?.role !== 'ADMIN') {
      throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của lớp mới tạo được hạn nộp.');
    }
    const data = parseInput(createSchema, input ?? {});
    if (brief.status === 'ARCHIVED') throw new AppError(409, 'CONFLICT', 'Lớp đã lưu trữ, không tạo được hạn nộp.');
    if (data.dueAt.getTime() <= this.clock.now().getTime()) throw new AppError(422, 'VALIDATION', 'Thời điểm này đã qua. Hãy chọn hạn nộp trong tương lai.');
    const row = await this.prisma.deadline.create({ data: { sectionId, ...data }, include: INCLUDE });
    return toDto(row);
  }

  /** Hạn nộp của một lớp, sớm nhất trước. Việc kiểm quyền xem lớp do controller làm. */
  async listForSection(sectionId: string): Promise<{ items: DeadlineDto[]; nextCursor: null }> {
    const rows = await this.prisma.deadline.findMany({ where: { sectionId }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], include: INCLUDE });
    return { items: rows.map(toDto), nextCursor: null };
  }

  /** Lịch của tôi: hạn nộp của mọi lớp tôi học (ACTIVE) hoặc dạy, từ đầu ngày hôm nay (giờ Việt Nam) trở đi. */
  async listMine(userId: string): Promise<{ items: DeadlineDto[]; nextCursor: null }> {
    const now = this.clock.now().getTime();
    const startOfDay = new Date(Math.floor((now + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS);
    const rows = await this.prisma.deadline.findMany({
      where: {
        dueAt: { gte: startOfDay },
        section: { OR: [{ lecturerId: userId }, { enrollments: { some: { userId, status: 'ACTIVE' } } }] },
      },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: 500,
      include: INCLUDE,
    });
    return { items: rows.map(toDto), nextCursor: null };
  }

  /**
   * Nhắc sinh viên ACTIVE của lớp khi `dueAt - 24h <= now < dueAt`, mỗi hạn nộp đúng một lần (đánh dấu `remindedAt` bằng UPDATE
   * có điều kiện, nên hai tiến trình chạy song song không nhắc đôi). Lớp ARCHIVED bỏ qua. Trả về số thông báo đã tạo.
   */
  async sendDueReminders(now: Date): Promise<number> {
    const due = await this.prisma.deadline.findMany({
      where: { remindedAt: null, dueAt: { gt: now, lte: new Date(now.getTime() + REMIND_BEFORE_MS) }, section: { status: { not: 'ARCHIVED' } } },
      include: INCLUDE,
      orderBy: { dueAt: 'asc' },
    });
    let sent = 0;
    for (const d of due) {
      const claimed = await this.prisma.deadline.updateMany({ where: { id: d.id, remindedAt: null }, data: { remindedAt: now } });
      if (claimed.count === 0) continue;
      const userIds = (await this.prisma.enrollment.findMany({ where: { sectionId: d.sectionId, status: 'ACTIVE' }, select: { userId: true } })).map((e) => e.userId);
      try {
        await this.notifications.notify(userIds, 'deadline.due', {
          title: `${d.section.course.name} (${d.section.code})`,
          body: `${d.title}: hạn ${dateTimeVn(d.dueAt)}, còn dưới 24 giờ.`,
          url: `/classes/${d.sectionId}?tab=deadlines`,
          sectionId: d.sectionId,
          deadlineId: d.id,
        });
      } catch (e) {
        // Hoàn lại dấu đã nhắc để lần chạy sau gửi lại, không mất nhắc.
        await this.prisma.deadline.updateMany({ where: { id: d.id, remindedAt: now }, data: { remindedAt: null } });
        throw e;
      }
      sent += userIds.length;
    }
    return sent;
  }
}
