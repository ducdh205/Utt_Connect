import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { ENV, type Env } from '../config/env';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(@Inject(ENV) env: Env) {
    this.client = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 200, 2000),
    });
    // Tránh sập tiến trình vì lỗi kết nối chưa có ai xử lý; health sẽ báo trạng thái.
    this.client.on('error', () => undefined);
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }
}
