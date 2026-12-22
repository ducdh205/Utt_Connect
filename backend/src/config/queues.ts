import type { Provider } from '@nestjs/common';
import { Queue, Worker, type ConnectionOptions, type Processor } from 'bullmq';
import { ENV, type Env } from './env';

export const NOTIFICATIONS_QUEUE = Symbol('NOTIFICATIONS_QUEUE');
export const LIFECYCLE_QUEUE = Symbol('LIFECYCLE_QUEUE');
export const AI_INGEST_QUEUE = Symbol('AI_INGEST_QUEUE');

/** Tên hàng đợi trong Redis: đẩy Web Push, vòng đời lớp học, nạp tài liệu cho trợ lý AI. */
export const NOTIFICATIONS_QUEUE_NAME = 'notifications';
export const LIFECYCLE_QUEUE_NAME = 'lifecycle';
export const AI_INGEST_QUEUE_NAME = 'ai-ingest';

/** Tùy chọn kết nối cho BullMQ, lấy từ REDIS_URL (kể cả số DB ở cuối đường dẫn). */
function connectionOf(env: Env): ConnectionOptions {
  const u = new URL(env.REDIS_URL);
  return {
    host: u.hostname,
    port: Number(u.port) || 6379,
    db: Number(u.pathname.replace('/', '')) || 0,
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
  };
}

/** Hàng đợi tự đóng khi ứng dụng dừng. Lỗi kết nối bị bỏ qua để không làm sập tiến trình. */
class AppQueue extends Queue {
  constructor(name: string, env: Env) {
    super(name, { connection: connectionOf(env) });
    this.on('error', () => undefined);
  }

  onModuleDestroy() {
    return this.close();
  }
}

const queue = (token: symbol, name: string): Provider => ({
  provide: token,
  inject: [ENV],
  useFactory: (env: Env) => new AppQueue(name, env),
});

export const QUEUES: Provider[] = [
  queue(NOTIFICATIONS_QUEUE, NOTIFICATIONS_QUEUE_NAME),
  queue(LIFECYCLE_QUEUE, LIFECYCLE_QUEUE_NAME),
  queue(AI_INGEST_QUEUE, AI_INGEST_QUEUE_NAME),
];

/** Tác vụ nền chỉ chạy ngoài môi trường kiểm thử: kiểm thử gọi thẳng processor, không chờ worker. */
export const workersEnabled = (env: Pick<Env, 'NODE_ENV'>) => env.NODE_ENV !== 'test';

export function startWorker(name: string, env: Env, processor: Processor): Worker {
  const worker = new Worker(name, processor, { connection: connectionOf(env), concurrency: 5 });
  worker.on('error', () => undefined);
  return worker;
}
