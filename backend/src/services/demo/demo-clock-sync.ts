import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock, isOffsettable } from '../../config/clock';
import { DEMO_CLOCK_KEY } from '../../config/demo-clock';
import { ENV, type Env } from '../../config/env';
import { workersEnabled } from '../../config/queues';
import { RedisService } from '../../config/redis.service';
import { notFound } from '../../utils/errors';

const SYNC_EVERY_MS = 5000;

/**
 * Lệch đồng hồ demo lưu ở Redis (`demo:clock:offsetDays`): nạp khi khởi động và đồng bộ mỗi 5 giây,
 * nên `npm run demo:reset` (xóa khóa này) đưa đồng hồ của API đang chạy về giờ thật mà không cần khởi động lại.
 */
@Injectable()
export class DemoClockSync implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('DemoClock');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onModuleInit() {
    await this.sync().catch(() => undefined);
    // Kiểm thử gọi sync() trực tiếp; vòng đồng bộ chỉ chạy ngoài môi trường kiểm thử (như worker).
    if (workersEnabled(this.env)) {
      this.timer = setInterval(() => void this.sync().catch(() => undefined), SYNC_EVERY_MS);
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Áp lệch trong Redis vào đồng hồ (không có khóa → 0). Chỉ đổi khi khác giá trị hiện tại. */
  async sync(): Promise<void> {
    if (!isOffsettable(this.clock)) return;
    const raw = await this.redis.client.get(DEMO_CLOCK_KEY);
    const days = raw !== null && Number.isInteger(Number(raw)) ? Number(raw) : 0;
    if (days === this.clock.getOffsetDays()) return;
    this.clock.setOffsetDays(days);
    this.logger.warn(`Đồng hồ demo lệch ${days} ngày so với giờ thật.`);
  }

  async set(days: number): Promise<void> {
    if (!isOffsettable(this.clock)) throw notFound('Không tìm thấy nội dung yêu cầu.');
    if (days === 0) await this.redis.client.del(DEMO_CLOCK_KEY);
    else await this.redis.client.set(DEMO_CLOCK_KEY, String(days));
    this.clock.setOffsetDays(days);
  }
}
