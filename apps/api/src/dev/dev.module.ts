import { Body, Controller, HttpCode, Inject, Injectable, Logger, Module, Post, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { LifecycleService } from '../classes/lifecycle.service';
import { CLOCK, isOffsettable, type Clock } from '../common/clock';
import { DEMO_CLOCK_KEY } from '../common/demo-clock';
import { Roles } from '../common/decorators/roles';
import { AppError } from '../common/errors';
import { RedisService } from '../common/redis.service';
import { ENV, type Env } from '../config/env';
import { workersEnabled } from '../jobs/jobs.module';

const bodySchema = z.object({
  offsetDays: z.number({ error: 'offsetDays phải là số nguyên.' }).int('offsetDays phải là số nguyên.').min(-3650).max(3650),
});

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
    if (!isOffsettable(this.clock)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.');
    if (days === 0) await this.redis.client.del(DEMO_CLOCK_KEY);
    else await this.redis.client.set(DEMO_CLOCK_KEY, String(days));
    this.clock.setOffsetDays(days);
  }
}

@Controller('dev')
@Roles('ADMIN')
export class DevController {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly lifecycle: LifecycleService,
    private readonly sync: DemoClockSync,
  ) {}

  /** Tua giờ ứng dụng (demo): đặt lệch `offsetDays` ngày so với giờ thật rồi lưu trữ ngay các lớp tới hạn. Gửi 0 để về giờ thật. */
  @Post('clock')
  @HttpCode(200)
  async setClock(@Body() body: unknown) {
    const parsed = bodySchema.safeParse(body ?? {});
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    await this.sync.set(parsed.data.offsetDays);
    const now = this.clock.now();
    const archived = await this.lifecycle.archiveDueSections(now);
    return { now: now.toISOString(), offsetDays: parsed.data.offsetDays, archived };
  }
}

/** Chỉ đăng ký controller khi DEMO_MODE: tắt thì route không tồn tại (404 với mọi người). */
@Module({})
export class DevModule {
  static register(demoMode: boolean) {
    return demoMode ? { module: DevModule, controllers: [DevController], providers: [DemoClockSync], exports: [DemoClockSync] } : { module: DevModule };
  }
}
