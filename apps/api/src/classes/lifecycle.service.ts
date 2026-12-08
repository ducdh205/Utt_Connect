import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CLOSING_DAYS, END_REMINDER_DAYS, LIFECYCLE_EVENTS, OVERDUE_ARCHIVE_DAYS, type SectionArchivedEvent } from '@utt/shared';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ClassesService } from './classes.service';

const DAY_MS = 86_400_000;
const dateVn = (d: Date) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);

/** ACTIVE → CLOSING → ARCHIVED. Chỉ giảng viên của lớp kết thúc hoặc mở lại. */
@Injectable()
export class LifecycleService {
  private readonly logger = new Logger(LifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly classes: ClassesService,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  private async requireLecturer(sectionId: string, actorId: string) {
    const brief = await this.classes.getSectionBrief(sectionId);
    if (brief.lecturerId !== actorId) throw new AppError(403, 'FORBIDDEN', 'Chỉ giảng viên của lớp mới được thao tác này.');
    return brief;
  }

  /** Người nhận thông báo của lớp: mọi thành viên và giảng viên, trừ `except`. */
  private async audience(sectionId: string, except?: string): Promise<string[]> {
    return (await this.classes.listParticipantIds(sectionId)).filter((id) => id !== except);
  }

  /** ACTIVE → CLOSING, ghi closingAt, báo cả lớp. Sai trạng thái → 409. */
  async closeSection(sectionId: string, actorId: string): Promise<void> {
    const brief = await this.requireLecturer(sectionId, actorId);
    const now = this.clock.now();
    const done = await this.prisma.classSection.updateMany({
      where: { id: sectionId, status: 'ACTIVE' },
      data: { status: 'CLOSING', closingAt: now },
    });
    if (done.count === 0) throw new AppError(409, 'CONFLICT', 'Chỉ kết thúc được môn đang học.');
    await this.notifications.notify(await this.audience(sectionId, actorId), 'section.closing', {
      title: `${brief.courseName} (${brief.code})`,
      body: `Giảng viên đã kết thúc môn. Lớp vẫn nhắn tin được trong ${CLOSING_DAYS} ngày, sau đó chuyển sang chỉ đọc.`,
      url: `/classes/${sectionId}`,
      sectionId,
      archiveAt: new Date(now.getTime() + CLOSING_DAYS * DAY_MS).toISOString(),
    });
  }

  /** CLOSING → ACTIVE (xóa closingAt). Đã ARCHIVED hoặc đang ACTIVE → 409. */
  async reopenSection(sectionId: string, actorId: string): Promise<void> {
    const brief = await this.requireLecturer(sectionId, actorId);
    const done = await this.prisma.classSection.updateMany({
      where: { id: sectionId, status: 'CLOSING', closingAt: { gt: new Date(this.clock.now().getTime() - CLOSING_DAYS * DAY_MS) } },
      data: { status: 'ACTIVE', closingAt: null },
    });
    if (done.count === 0) throw new AppError(409, 'CONFLICT', 'Chỉ mở lại được môn trong 14 ngày kể từ lúc kết thúc, lớp đã lưu trữ thì không mở lại được.');
    await this.notifications.notify(await this.audience(sectionId, actorId), 'section.reopened', {
      title: `${brief.courseName} (${brief.code})`,
      body: 'Giảng viên đã mở lại môn học.',
      url: `/classes/${sectionId}`,
      sectionId,
    });
  }

  /**
   * CLOSING từ đủ 14 ngày, hoặc ACTIVE quá `semester.endDate` + 30 ngày → ARCHIVED (archivedAt = now).
   * Phát `section.archived {sectionId}` cho mỗi lớp. Trả về số lớp vừa lưu trữ; chạy lại không làm gì thêm.
   */
  async archiveDueSections(now: Date): Promise<number> {
    const closingCutoff = new Date(now.getTime() - CLOSING_DAYS * DAY_MS);
    const overdueCutoff = new Date(now.getTime() - OVERDUE_ARCHIVE_DAYS * DAY_MS);
    const due = await this.prisma.classSection.findMany({
      where: {
        OR: [
          { status: 'CLOSING', closingAt: { lte: closingCutoff } },
          { status: 'ACTIVE', semester: { endDate: { lte: overdueCutoff } } },
        ],
      },
      select: { id: true, status: true },
    });
    let archived = 0;
    for (const s of due) {
      // Điều kiện trạng thái trong UPDATE: hai tiến trình chạy song song không lưu trữ một lớp hai lần.
      const done = await this.prisma.classSection.updateMany({ where: { id: s.id, status: s.status }, data: { status: 'ARCHIVED', archivedAt: now } });
      if (done.count === 0) continue;
      archived++;
      this.events.emit(LIFECYCLE_EVENTS.sectionArchived, { sectionId: s.id } satisfies SectionArchivedEvent);
      try {
        const brief = await this.classes.getSectionBrief(s.id);
        await this.notifications.notify(await this.audience(s.id), 'section.archived', {
          title: `${brief.courseName} (${brief.code})`,
          body: 'Lớp đã lưu trữ, chỉ đọc.',
          url: `/classes/${s.id}`,
          sectionId: s.id,
        });
      } catch (e) {
        this.logger.error(`Báo lưu trữ lớp ${s.id} lỗi: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
      }
    }
    return archived;
  }

  /** Nhắc giảng viên các lớp ACTIVE mà học kỳ kết thúc trong vòng 3 ngày (hoặc đã qua hạn). Mỗi lớp nhắc một lần. Trả về số lời nhắc đã gửi. */
  async remindEndingSections(now: Date): Promise<number> {
    const horizon = new Date(now.getTime() + END_REMINDER_DAYS * DAY_MS);
    const sections = await this.prisma.classSection.findMany({
      where: { status: 'ACTIVE', semester: { endDate: { lte: horizon } } },
      select: { id: true, code: true, lecturerId: true, course: { select: { name: true } }, semester: { select: { name: true, endDate: true } } },
    });
    let sent = 0;
    for (const s of sections) {
      if (await this.notifications.existsForSection(s.lecturerId, 'section.end_reminder', s.id)) continue;
      await this.notifications.notify([s.lecturerId], 'section.end_reminder', {
        title: `${s.course.name} (${s.code})`,
        body: `${s.semester.name} kết thúc ngày ${dateVn(s.semester.endDate)}. Hãy bấm "Kết thúc môn" khi đã xong; lớp không kết thúc sẽ tự lưu trữ sau ${OVERDUE_ARCHIVE_DAYS} ngày.`,
        url: `/classes/${s.id}`,
        sectionId: s.id,
      });
      sent++;
    }
    return sent;
  }
}
