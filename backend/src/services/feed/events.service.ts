import { Injectable } from '@nestjs/common';
import type { AttendanceDto, EventDto, Page } from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { eventInclude, eventSchema, toEventDto } from '../../models/feed.model';
import { forbidden, notFound } from '../../utils/errors';
import { type PageOptions, clampLimit, decodeCursor, encodeCursor, paginate } from '../../utils/pagination';
import { assertClean } from '../../utils/text';
import { parseInput } from '../../utils/validation';
import { SafetyService } from '../moderation/safety.service';
import { PagesService } from './pages.service';

/** Sự kiện của trang chính thức. */
@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pages: PagesService,
    private readonly safety: SafetyService,
  ) {}

  /** Chỉ quản trị trang tạo sự kiện. Thời gian lưu UTC, giao diện hiển thị theo Asia/Ho_Chi_Minh. */
  async createEvent(
    userId: string,
    pageId: string,
    input: { title: unknown; place: unknown; startsAt: unknown },
  ): Promise<EventDto> {
    await this.pages.requirePage(pageId);
    if (!(await this.pages.isPageAdmin(userId, pageId))) throw forbidden('Chỉ quản trị trang mới tạo được sự kiện.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const data = parseInput(eventSchema, input);
    assertClean(data.title, data.place);
    const row = await this.prisma.event.create({ data: { pageId, ...data }, include: eventInclude(userId) });
    return toEventDto(row);
  }

  async listPageEvents(userId: string, pageId: string, page: PageOptions = {}): Promise<Page<EventDto>> {
    await this.pages.requirePage(pageId);
    const limit = clampLimit(page.limit);
    const after = page.cursor ? decodeCursor(page.cursor) : null; // con trỏ của sự kiện giữ startsAt thay cho createdAt
    const rows = await this.prisma.event.findMany({
      where: {
        pageId,
        ...(after && {
          OR: [{ startsAt: { gt: after.createdAt } }, { startsAt: after.createdAt, id: { gt: after.id } }],
        }),
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      include: eventInclude(userId),
    });
    const { items, nextCursor } = paginate(rows, limit, (e) => encodeCursor({ createdAt: e.startsAt, id: e.id }));
    return { items: items.map(toEventDto), nextCursor };
  }

  /** Tham gia (mặc định) hoặc bỏ tham gia; gọi lặp lại không đổi gì thêm. */
  async attend(userId: string, eventId: string, attending = true): Promise<AttendanceDto> {
    const ev = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!ev) throw notFound('Không tìm thấy sự kiện này.');
    if (attending) {
      await this.prisma.eventAttendee.upsert({
        where: { eventId_userId: { eventId, userId } },
        update: {},
        create: { eventId, userId },
      });
    } else {
      await this.prisma.eventAttendee.deleteMany({ where: { eventId, userId } });
    }
    return { attending, attendeeCount: await this.prisma.eventAttendee.count({ where: { eventId } }) };
  }
}
