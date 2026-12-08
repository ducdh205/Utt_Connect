import { Body, Controller, HttpCode, Inject, Module, Post } from '@nestjs/common';
import { z } from 'zod';
import { LifecycleService } from '../classes/lifecycle.service';
import { CLOCK, isOffsettable, type Clock } from '../common/clock';
import { Roles } from '../common/decorators/roles';
import { AppError } from '../common/errors';

const bodySchema = z.object({
  offsetDays: z.number({ error: 'offsetDays phải là số nguyên.' }).int('offsetDays phải là số nguyên.').min(-3650).max(3650),
});

@Controller('dev')
@Roles('ADMIN')
export class DevController {
  constructor(
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly lifecycle: LifecycleService,
  ) {}

  /** Tua giờ ứng dụng (demo): đặt lệch `offsetDays` ngày so với giờ thật rồi lưu trữ ngay các lớp tới hạn. */
  @Post('clock')
  @HttpCode(200)
  async setClock(@Body() body: unknown) {
    const parsed = bodySchema.safeParse(body ?? {});
    if (!parsed.success) throw new AppError(422, 'VALIDATION', parsed.error.issues[0].message);
    if (!isOffsettable(this.clock)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.');
    this.clock.setOffsetDays(parsed.data.offsetDays);
    const now = this.clock.now();
    const archived = await this.lifecycle.archiveDueSections(now);
    return { now: now.toISOString(), archived };
  }
}

/** Chỉ đăng ký controller khi DEMO_MODE: tắt thì route không tồn tại (404 với mọi người). */
@Module({})
export class DevModule {
  static register(demoMode: boolean) {
    return { module: DevModule, controllers: demoMode ? [DevController] : [] };
  }
}
