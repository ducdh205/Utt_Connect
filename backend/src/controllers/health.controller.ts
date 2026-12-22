import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CLOCK, type Clock, isOffsettable } from '../config/clock';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../config/prisma.service';
import { RedisService } from '../config/redis.service';
import { Public } from '../middlewares/decorators';

const TIMEOUT_MS = 2000;

function withTimeout(p: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([p, timeout]).then(
    () => clearTimeout(timer),
    (e) => {
      clearTimeout(timer);
      throw e;
    },
  );
}

async function probe(fn: () => Promise<unknown>): Promise<'ok' | 'down'> {
  try {
    await withTimeout(fn(), TIMEOUT_MS);
    return 'ok';
  } catch {
    return 'down';
  }
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const [db, redis] = await Promise.all([
      probe(() => this.prisma.$queryRaw`SELECT 1`),
      probe(() => this.redis.client.ping()),
    ]);
    if (db !== 'ok' || redis !== 'ok') res.status(503);
    // DEMO_MODE: báo số ngày đang tua đồng hồ (POST /api/dev/clock) để người vận hành thấy ngay khi quên đặt lại.
    if (this.env.DEMO_MODE)
      return { db, redis, clockOffsetDays: isOffsettable(this.clock) ? this.clock.getOffsetDays() : 0 };
    return { db, redis };
  }
}
