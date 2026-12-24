import { Inject, Injectable } from '@nestjs/common';
import { RESTRICTION_LABELS, type MyRestrictionDto, type RestrictionDto, type RestrictionFeature } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { RESTRICT_DURATION_HOURS, type RestrictInput, restrictSchema } from '../../models/moderation.model';
import { forbidden, invalid, notFound } from '../../utils/errors';
import { NEWEST_FIRST } from '../../utils/pagination';
import { formatVnDateTime, HOUR_MS } from '../../utils/time';
import { parseInput } from '../../utils/validation';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { SafetyService } from './safety.service';

/** Hạn chế tạm thời một tính năng (nhắn tin, đăng bài, bán hàng) của người vi phạm. */
@Injectable()
export class RestrictionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly safety: SafetyService,
    private readonly notifications: NotificationsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Kiểm tính năng và thời hạn. `durationHours` tính từ giờ máy chủ; không có thì dùng `until` tuyệt đối. */
  parse({ feature, until, durationHours }: RestrictInput): { feature: RestrictionFeature; until: Date } {
    if (durationHours === undefined || durationHours === null) return parseInput(restrictSchema, { feature, until });
    const hours = Number(durationHours);
    if (!RESTRICT_DURATION_HOURS.includes(hours)) throw invalid('Thời hạn hạn chế không hợp lệ.');
    return parseInput(restrictSchema, { feature, until: new Date(this.clock.now().getTime() + hours * HOUR_MS) });
  }

  async restrict(actorId: string, userId: string, input: RestrictInput): Promise<void> {
    const { feature, until } = this.parse(input);
    await this.users.assertStaff(actorId, 'Bạn không có quyền hạn chế người dùng.');
    const target = await this.users.findById(userId);
    if (!target) throw notFound('Không tìm thấy người dùng này.');
    if (target.role === 'ADMIN' || target.id === actorId) throw forbidden('Không thể hạn chế tài khoản này.');
    if (target.role === 'MODERATOR' && (await this.users.findById(actorId))?.role !== 'ADMIN') {
      throw forbidden('Chỉ quản trị viên mới hạn chế được người điều hành.');
    }
    if (until <= this.clock.now()) throw invalid('Thời điểm hết hạn phải ở tương lai.');
    await this.prisma.restriction.create({ data: { userId, feature, until } });
    await this.safety.audit(actorId, 'user.restrict', 'User', userId, { feature, until: until.toISOString() });
    await this.notifications.notify([userId], 'user.restricted', {
      title: 'Tài khoản của bạn bị hạn chế',
      body: `Bạn bị hạn chế ${RESTRICTION_LABELS[feature]} đến ${formatVnDateTime(until)} giờ VN.`,
      url: '/settings',
    });
  }

  /** Hạn chế còn hiệu lực, mới nhất trước; lọc theo người dùng nếu có `userId`. */
  async listRestrictions(q: { userId?: string } = {}): Promise<{ items: RestrictionDto[] }> {
    const rows = await this.prisma.restriction.findMany({
      where: { until: { gt: this.clock.now() }, userId: q.userId || undefined },
      orderBy: NEWEST_FIRST,
      take: 100,
    });
    const users = await this.users.mapByIds(rows.map((r) => r.userId));
    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: users.get(r.userId)?.name ?? '',
        feature: r.feature as RestrictionFeature,
        until: r.until.toISOString(),
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Hạn chế còn hiệu lực của chính mình. Một tính năng có thể bị hạn chế nhiều lần: lấy ngày hết hạn xa nhất. */
  async listMine(userId: string): Promise<{ items: MyRestrictionDto[] }> {
    const rows = await this.prisma.restriction.groupBy({
      by: ['feature'],
      where: { userId, until: { gt: this.clock.now() } },
      _max: { until: true },
      orderBy: { feature: 'asc' },
    });
    return {
      items: rows.map((r) => ({ feature: r.feature as RestrictionFeature, until: r._max.until!.toISOString() })),
    };
  }

  /** Gỡ trước hạn (cho hết hạn ngay), ghi nhật ký và báo người được gỡ. */
  async liftRestriction(actorId: string, restrictionId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền gỡ hạn chế.');
    const now = this.clock.now();
    const restriction = await this.prisma.restriction.findFirst({ where: { id: restrictionId, until: { gt: now } } });
    if (!restriction) throw notFound('Không tìm thấy hạn chế đang có hiệu lực.');
    const { userId, feature } = restriction;
    await this.prisma.restriction.update({ where: { id: restrictionId }, data: { until: now } });
    await this.safety.audit(actorId, 'user.unrestrict', 'User', userId, { feature, restrictionId });
    await this.notifications.notify([userId], 'user.unrestricted', {
      title: 'Tài khoản của bạn đã được gỡ hạn chế',
      body: `Bạn đã ${RESTRICTION_LABELS[feature as RestrictionFeature]} lại được.`,
      url: '/',
    });
  }
}
