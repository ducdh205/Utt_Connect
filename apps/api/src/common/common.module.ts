import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AUDIT, NoopAudit } from './audit';
import { CLOCK, SystemClock } from './clock';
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
    { provide: CLOCK, useClass: SystemClock },
    { provide: AUDIT, useClass: NoopAudit },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [PrismaService, RedisService, StorageService, CLOCK, AUDIT],
})
export class CommonModule {}
