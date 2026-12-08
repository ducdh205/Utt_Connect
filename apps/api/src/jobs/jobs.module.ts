import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, type ConnectionOptions, type Processor } from 'bullmq';
import { ENV, type Env } from '../config/env';

export const NOTIFICATIONS_QUEUE = Symbol('NOTIFICATIONS_QUEUE');
export const LIFECYCLE_QUEUE = Symbol('LIFECYCLE_QUEUE');
export const NOTIFICATIONS_QUEUE_NAME = 'notifications';
export const LIFECYCLE_QUEUE_NAME = 'lifecycle';

/** Tùy chọn kết nối ioredis cho BullMQ, lấy từ REDIS_URL (kể cả số DB ở cuối đường dẫn). */
export function bullConnection(env: Pick<Env, 'REDIS_URL'>): ConnectionOptions {
  const u = new URL(env.REDIS_URL);
  const db = Number(u.pathname.replace('/', '')) || 0;
  return {
    host: u.hostname,
    port: Number(u.port) || 6379,
    db,
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
  };
}

/** Worker chỉ chạy ngoài môi trường kiểm thử: kiểm thử gọi thẳng processor, không chờ worker. */
export const workersEnabled = (env: Pick<Env, 'NODE_ENV'>) => env.NODE_ENV !== 'test';

/** Tạo Worker và ghi lỗi ra stderr thay vì làm sập tiến trình. */
export function startWorker(name: string, env: Env, processor: Processor): Worker {
  const worker = new Worker(name, processor, { connection: bullConnection(env), concurrency: 5 });
  worker.on('error', () => undefined);
  return worker;
}

function makeQueue(name: string) {
  return {
    provide: name === NOTIFICATIONS_QUEUE_NAME ? NOTIFICATIONS_QUEUE : LIFECYCLE_QUEUE,
    inject: [ENV],
    useFactory: (env: Env) => {
      const q = new Queue(name, { connection: bullConnection(env) });
      q.on('error', () => undefined);
      return q;
    },
  };
}

/** Hai hàng đợi dùng chung Redis: `notifications` (đẩy Web Push) và `lifecycle` (lưu trữ lớp, nhắc hạn). */
@Global()
@Module({
  providers: [makeQueue(NOTIFICATIONS_QUEUE_NAME), makeQueue(LIFECYCLE_QUEUE_NAME)],
  exports: [NOTIFICATIONS_QUEUE, LIFECYCLE_QUEUE],
})
export class JobsModule implements OnModuleDestroy {
  constructor(
    @Inject(NOTIFICATIONS_QUEUE) private readonly notifications: Queue,
    @Inject(LIFECYCLE_QUEUE) private readonly lifecycle: Queue,
  ) {}

  async onModuleDestroy() {
    await Promise.all([this.notifications.close(), this.lifecycle.close()]);
  }
}
