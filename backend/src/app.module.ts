import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { CLOCK, OffsetClock, SystemClock } from './config/clock';
import { type Env, ENV } from './config/env';
import { PrismaService } from './config/prisma.service';
import { QUEUES } from './config/queues';
import { RedisService } from './config/redis.service';
import { StorageService } from './config/storage.service';
import { CONTROLLERS, DEMO_CONTROLLERS } from './controllers';
import { AuthGuard } from './middlewares/auth.guard';
import { AllExceptionsFilter } from './middlewares/error.filter';
import { RolesGuard } from './middlewares/roles.guard';
import { SessionRenewalInterceptor } from './middlewares/session-renewal.interceptor';
import { DEMO_SERVICES, SERVICES } from './services';

@Module({})
export class AppModule {
  /** DEMO_MODE: thêm API tua đồng hồ (`POST /api/dev/clock`); tắt thì đường dẫn đó không tồn tại. */
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [EventEmitterModule.forRoot()],
      controllers: [...CONTROLLERS, ...(env.DEMO_MODE ? DEMO_CONTROLLERS : [])],
      providers: [
        { provide: ENV, useValue: env },
        { provide: CLOCK, useClass: env.DEMO_MODE ? OffsetClock : SystemClock },
        PrismaService,
        RedisService,
        StorageService,
        ...QUEUES,
        ...SERVICES,
        ...(env.DEMO_MODE ? DEMO_SERVICES : []),
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        // Thứ tự quan trọng: xác thực rồi mới kiểm tra vai trò.
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_INTERCEPTOR, useClass: SessionRenewalInterceptor },
      ],
    };
  }
}
