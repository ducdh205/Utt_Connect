import { Inject, Injectable } from '@nestjs/common';
import type { DeadlineDto } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { type CreateDeadlineInput, DEADLINE_INCLUDE, deadlineSchema, toDeadlineDto } from '../../models/class.model';
import { conflict, forbidden, invalid } from '../../utils/errors';
import { DAY_MS, formatVnTimeDate, HOUR_MS, VN_OFFSET_MS } from '../../utils/time';
import { parseInput } from '../../utils/validation';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { ClassesService } from './classes.service';

const REMIND_BEFORE_MS = 24 * HOUR_MS;
const SOONEST_FIRST = [{ dueAt: 'asc' as const }, { id: 'asc' as const }];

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
      throw forbidden('Chỉ giảng viên của lớp mới tạo được hạn nộp.');
    }
    const data = parseInput(deadlineSchema, input ?? {});
    if (brief.status === 'ARCHIVED') throw conflict('Lớp đã lưu trữ, không tạo được hạn nộp.');
    if (data.dueAt.getTime() <= this.clock.now().getTime())
      throw invalid('Thời điểm này đã qua. Hãy chọn hạn nộp trong tương lai.');
    const row = await this.prisma.deadline.create({ data: { sectionId, ...data }, include: DEADLINE_INCLUDE });
    return toDeadlineDto(row);
  }

  /** Hạn nộp của một lớp, sớm nhất trước. Việc kiểm quyền xem lớp do controller làm. */
  async listForSection(sectionId: string): Promise<{ items: DeadlineDto[]; nextCursor: null }> {
    const rows = await this.prisma.deadline.findMany({
      where: { sectionId },
      orderBy: SOONEST_FIRST,
      include: DEADLINE_INCLUDE,
    });
    return { items: rows.map(toDeadlineDto), nextCursor: null };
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
      orderBy: SOONEST_FIRST,
      take: 500,
      include: DEADLINE_INCLUDE,
    });
    return { items: rows.map(toDeadlineDto), nextCursor: null };
  }

  /**
   * Nhắc sinh viên ACTIVE của lớp khi `dueAt - 24h <= now < dueAt`, mỗi hạn nộp đúng một lần (đánh dấu `remindedAt` bằng UPDATE
   * có điều kiện, nên hai tiến trình chạy song song không nhắc đôi). Lớp ARCHIVED bỏ qua. Trả về số thông báo đã tạo.
   */
  async sendDueReminders(now: Date): Promise<number> {
    const due = await this.prisma.deadline.findMany({
      where: {
        remindedAt: null,
        dueAt: { gt: now, lte: new Date(now.getTime() + REMIND_BEFORE_MS) },
        section: { status: { not: 'ARCHIVED' } },
      },
      include: DEADLINE_INCLUDE,
      orderBy: { dueAt: 'asc' },
    });
    let sent = 0;
    for (const d of due) {
      const claimed = await this.prisma.deadline.updateMany({
        where: { id: d.id, remindedAt: null },
        data: { remindedAt: now },
      });
      if (claimed.count === 0) continue;
      const userIds = await this.classes.listActiveStudentIds(d.sectionId);
      try {
        await this.notifications.notify(userIds, 'deadline.due', {
          title: `${d.section.course.name} (${d.section.code})`,
          body: `${d.title}: hạn ${formatVnTimeDate(d.dueAt)}, còn dưới 24 giờ.`,
          url: `/classes/${d.sectionId}?tab=deadlines`,
          sectionId: d.sectionId,
          deadlineId: d.id,
          expiresAt: d.dueAt.toISOString(),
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
