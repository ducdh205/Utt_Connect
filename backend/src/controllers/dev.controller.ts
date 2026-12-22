import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { CLOCK, type Clock } from '../config/clock';
import { Roles } from '../middlewares/decorators';
import { LifecycleService } from '../services/classes/lifecycle.service';
import { DemoClockSync } from '../services/demo/demo-clock-sync';
import { parseInput } from '../utils/validation';

const OFFSET_INVALID = 'offsetDays phải là số nguyên.';
const clockSchema = z.object({
  offsetDays: z.number({ error: OFFSET_INVALID }).int(OFFSET_INVALID).min(-3650).max(3650),
});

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
    const { offsetDays } = parseInput(clockSchema, body ?? {});
    await this.sync.set(offsetDays);
    const now = this.clock.now();
    return { now: now.toISOString(), offsetDays, archived: await this.lifecycle.archiveDueSections(now) };
  }
}
