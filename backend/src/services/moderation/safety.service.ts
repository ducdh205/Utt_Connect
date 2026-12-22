import { Inject, Injectable } from '@nestjs/common';
import { RESTRICTION_LABELS, type RestrictionFeature } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { RedisService } from '../../config/redis.service';
import { Prisma } from '../../generated/prisma/client';
import { unique } from '../../utils/collections';
import { AppError } from '../../utils/errors';
import { DAY_MS, formatVnDateTime, VN_OFFSET_MS } from '../../utils/time';

const ACTIVE_SET_TTL_SECONDS = 15 * 86_400;

/** Khóa tuần ISO theo giờ Việt Nam: `active:<năm ISO>-W<tuần>`. */
function activeWeekKey(at: Date): string {
  const d = new Date(Math.floor((at.getTime() + VN_OFFSET_MS) / DAY_MS) * DAY_MS);
  const dayNum = d.getUTCDay() || 7; // thứ Hai = 1 ... Chủ nhật = 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // thứ Năm của tuần này quyết định năm ISO
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return `active:${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Phần nền mà mọi khối khác gọi tới: ghi nhật ký, kiểm tra chặn và hạn chế, đếm người dùng hoạt động theo tuần. */
@Injectable()
export class SafetyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async audit(
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    meta?: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId,
        action,
        targetType,
        targetId,
        meta: meta === undefined ? Prisma.DbNull : (meta as Prisma.InputJsonValue),
      },
    });
  }

  /** Hai chiều: a chặn b hoặc b chặn a. */
  async isBlocked(a: string, b: string): Promise<boolean> {
    const where = {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    };
    return (await this.prisma.block.count({ where })) > 0;
  }

  /** Mã những người đã chặn `userId` hoặc bị `userId` chặn (hai chiều). */
  async blockedWith(userId: string): Promise<string[]> {
    const rows = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return unique(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)));
  }

  /** Còn hạn chế chưa hết hạn cho tính năng này thì 403 RESTRICTED, báo thời điểm hết hạn lâu nhất. */
  async assertNotRestricted(userId: string, feature: RestrictionFeature): Promise<void> {
    const r = await this.prisma.restriction.findFirst({
      where: { userId, feature, until: { gt: this.clock.now() } },
      orderBy: { until: 'desc' },
    });
    if (!r) return;
    throw new AppError(
      403,
      'RESTRICTED',
      `Tài khoản của bạn đang bị hạn chế ${RESTRICTION_LABELS[feature]} đến ${formatVnDateTime(r.until)} giờ VN`,
    );
  }

  /** Ghi nhận người dùng có yêu cầu xác thực trong tuần ISO hiện tại. Lỗi Redis không làm hỏng yêu cầu. */
  async recordActivity(userId: string): Promise<void> {
    const key = activeWeekKey(this.clock.now());
    try {
      await this.redis.client.multi().sadd(key, userId).expire(key, ACTIVE_SET_TTL_SECONDS).exec();
    } catch {
      // Chỉ là thống kê.
    }
  }

  async weeklyActiveUsers(): Promise<number> {
    return this.redis.client.scard(activeWeekKey(this.clock.now()));
  }
}
