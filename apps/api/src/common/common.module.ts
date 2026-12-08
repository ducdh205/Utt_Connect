import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AUDIT, NoopAudit } from './audit';
import { ENV, type Env } from '../config/env';
import { CLOCK, OffsetClock, SystemClock } from './clock';
import { AllExceptionsFilter } from './errors';
import { HealthController } from './health.controller';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { StorageService } from './storage.service';

@Global()
@Module({
  controllers: [HealthController],
  providers: [
    PrismaService,
    RedisService,
    StorageService,
    // DEMO_MODE: đồng hồ tua được (POST /api/dev/clock); còn lại dùng giờ hệ thống.
    { provide: CLOCK, inject: [ENV], useFactory: (env: Env) => (env.DEMO_MODE ? new OffsetClock() : new SystemClock()) },
    { provide: AUDIT, useClass: NoopAudit },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [PrismaService, RedisService, StorageService, CLOCK, AUDIT],
})
export class CommonModule {}
