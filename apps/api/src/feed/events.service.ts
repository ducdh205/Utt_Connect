import { Injectable } from '@nestjs/common';
import { EVENT_PLACE_MAX, EVENT_TITLE_MAX, type AttendanceDto, type EventDto, type Page } from '@utt/shared';
import { z } from 'zod';
import { AppError } from '../common/errors';
import { assertClean } from '../common/text';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import { parseInput } from '../common/validation';
import { SafetyService } from '../moderation/safety.service';
import { decodeCursor, encodeCursor, FEED_DEFAULT_LIMIT, FEED_MAX_LIMIT } from './feed.service';
import { PagesService } from './pages.service';

const text = (label: string, max: number) =>
  z
    .string({ error: `${label} không hợp lệ.` })
    .transform((s) => s.normalize('NFC').trim())
    .pipe(z.string().min(1, `${label} không được để trống.`).max(max, `${label} tối đa ${max} ký tự.`));

const eventSchema = z.object({
  title: text('Tên sự kiện', EVENT_TITLE_MAX),
  place: text('Địa điểm', EVENT_PLACE_MAX),
  startsAt: z
    .string({ error: 'Thời gian bắt đầu không hợp lệ.' })
    .regex(/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/i, 'Thời gian bắt đầu không hợp lệ, cần có múi giờ.')
    .transform((s) => new Date(s))
    .refine((d) => !Number.isNaN(d.getTime()), 'Thời gian bắt đầu không hợp lệ.'),
});

type EventRow = { id: string; pageId: string; title: string; place: string; startsAt: Date; _count: { attendees: number }; attendees: { id: string }[] };

const eventInclude = (userId: string) => ({ _count: { select: { attendees: true } }, attendees: { where: { userId }, select: { id: true }, take: 1 } }) as const;

const toDto = (e: EventRow): EventDto => ({
  id: e.id,
  pageId: e.pageId,
  title: e.title,
  place: e.place,
  startsAt: e.startsAt.toISOString(),
  attendeeCount: e._count.attendees,
  attending: e.attendees.length > 0,
});

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pages: PagesService,
    private readonly safety: SafetyService,
  ) {}

  /** Chỉ quản trị trang tạo sự kiện. Thời gian lưu UTC, giao diện hiển thị theo Asia/Ho_Chi_Minh. */
  async createEvent(userId: string, pageId: string, input: { title: unknown; place: unknown; startsAt: unknown }): Promise<EventDto> {
    await this.pages.requirePage(pageId);
    if (!(await this.pages.isPageAdmin(userId, pageId))) throw new AppError(403, 'FORBIDDEN', 'Chỉ quản trị trang mới tạo được sự kiện.');
    await this.safety.assertNotRestricted(userId, 'POST');
    const data = parseInput(eventSchema, input);
    assertClean(data.title, data.place);
    const row = await this.prisma.event.create({ data: { pageId, ...data }, include: eventInclude(userId) });
    return toDto(row);
  }

  async listPageEvents(userId: string, pageId: string, q: { cursor?: string; limit?: number } = {}): Promise<Page<EventDto>> {
    await this.pages.requirePage(pageId);
    const limit = q.limit === undefined || !Number.isFinite(q.limit) ? FEED_DEFAULT_LIMIT : Math.min(FEED_MAX_LIMIT, Math.max(1, Math.floor(q.limit)));
    const c = q.cursor ? decodeCursor(q.cursor) : null;
    const rows = await this.prisma.event.findMany({
      where: { pageId, ...(c ? { OR: [{ startsAt: { gt: c.createdAt } }, { startsAt: c.createdAt, id: { gt: c.id } }] } : {}) },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      include: eventInclude(userId),
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.startsAt, r.id));
    return { items: page.items.map(toDto), nextCursor: page.nextCursor };
  }

  /** Tham gia (mặc định) hoặc bỏ tham gia; gọi lặp lại không đổi gì thêm. */
  async attend(userId: string, eventId: string, attending = true): Promise<AttendanceDto> {
    const ev = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!ev) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy sự kiện này.');
    if (attending) {
      await this.prisma.eventAttendee.upsert({ where: { eventId_userId: { eventId, userId } }, update: {}, create: { eventId, userId } });
    } else {
      await this.prisma.eventAttendee.deleteMany({ where: { eventId, userId } });
    }
    return { attending, attendeeCount: await this.prisma.eventAttendee.count({ where: { eventId } }) };
  }
}
