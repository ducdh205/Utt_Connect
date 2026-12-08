import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from './decorators/public';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';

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
  ) {}

  @Public()
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const [db, redis] = await Promise.all([
      probe(() => this.prisma.$queryRaw`SELECT 1`),
      probe(() => this.redis.client.ping()),
    ]);
    if (db !== 'ok' || redis !== 'ok') res.status(503);
    return { db, redis };
  }
}
