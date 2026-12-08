import { Inject, Injectable } from '@nestjs/common';
import { RESTRICTION_LABELS, type RestrictionFeature } from '@utt/shared';
import type { AuditPort } from '../common/audit';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { PrismaService } from '../common/prisma.service';
import { RedisService } from '../common/redis.service';
import { Prisma } from '../generated/prisma/client';

const VN_OFFSET_MS = 7 * 3_600_000;
export const ACTIVE_SET_TTL_SECONDS = 15 * 86_400;

/** Khóa tuần ISO theo giờ Việt Nam: `active:<năm ISO>-W<tuần>`. */
export function activeWeekKey(at: Date): string {
  const d = new Date(Math.floor((at.getTime() + VN_OFFSET_MS) / 86_400_000) * 86_400_000);
  const dayNum = d.getUTCDay() || 7; // thứ Hai = 1 ... Chủ nhật = 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // thứ Năm của tuần này quyết định năm ISO
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `active:${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** `dd/MM/yyyy HH:mm` theo giờ Việt Nam. */
export function formatVn(date: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/**
 * Phần nền của kiểm duyệt, chỉ phụ thuộc DB/Redis để chat, feed và users gọi được mà không tạo vòng phụ thuộc:
 * nhật ký (AUDIT), chặn hai chiều, kiểm tra hạn chế, đếm người dùng hoạt động theo tuần.
 */
@Injectable()
export class SafetyService implements AuditPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async audit(actorId: string, action: string, targetType: string, targetId: string, meta?: Record<string, unknown>): Promise<void> {
    await this.prisma.auditLog.create({
      data: { actorId, action, targetType, targetId, meta: meta === undefined ? Prisma.DbNull : (meta as Prisma.InputJsonValue) },
    });
  }

  /** Hai chiều: a chặn b hoặc b chặn a. */
  async isBlocked(a: string, b: string): Promise<boolean> {
    return (
      (await this.prisma.block.count({
        where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] },
      })) > 0
    );
  }

  /** Mã những người đã chặn `userId` hoặc bị `userId` chặn (hai chiều). */
  async blockedWith(userId: string): Promise<string[]> {
    const rows = await this.prisma.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    return [...new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)))];
  }

  /** true nếu mới tạo, false nếu đã chặn từ trước. */
  async addBlock(blockerId: string, blockedId: string): Promise<boolean> {
    const r = await this.prisma.block.createMany({ data: [{ blockerId, blockedId }], skipDuplicates: true });
    return r.count > 0;
  }

  async removeBlock(blockerId: string, blockedId: string): Promise<void> {
    await this.prisma.block.deleteMany({ where: { blockerId, blockedId } });
  }

  listBlocks(blockerId: string) {
    return this.prisma.block.findMany({ where: { blockerId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  }

  /** Còn hạn chế chưa hết hạn cho tính năng này thì 403 RESTRICTED, báo thời điểm hết hạn lâu nhất. */
  async assertNotRestricted(userId: string, feature: RestrictionFeature): Promise<void> {
    const r = await this.prisma.restriction.findFirst({
      where: { userId, feature, until: { gt: this.clock.now() } },
      orderBy: { until: 'desc' },
    });
    if (!r) return;
    throw new AppError(403, 'RESTRICTED', `Tài khoản của bạn đang bị hạn chế ${RESTRICTION_LABELS[feature]} đến ${formatVn(r.until)} giờ VN`);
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
