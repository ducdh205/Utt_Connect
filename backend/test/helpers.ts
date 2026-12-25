import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { type Socket as ClientSocket, io as ioClient } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { type Clock, CLOCK } from '../src/config/clock';
import { loadEnv } from '../src/config/env';
import { PrismaService } from '../src/config/prisma.service';
import { RedisService } from '../src/config/redis.service';
import type { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { configureApp } from '../src/main';
import { IDENTITY_KEYS } from '../src/services/auth/identity-keys';
import { type PushSender, WEB_PUSH_SENDER } from '../src/services/notifications/push.service';
import { testIdentityKeys } from './fixtures/keys';

export class FakeClock implements Clock {
  private readonly baseline: Date;
  constructor(private current = new Date('2026-12-08T03:00:00Z')) {
    this.baseline = new Date(current);
  }
  /** Giống OffsetClock của chế độ demo: giờ = mốc ban đầu + n ngày. */
  private offsetDays = 0;
  setOffsetDays(n: number) {
    this.offsetDays = n;
    this.current = new Date(this.baseline.getTime() + n * 86_400_000);
  }
  getOffsetDays(): number {
    return this.offsetDays;
  }
  now(): Date {
    return new Date(this.current);
  }
  set(d: Date | string) {
    this.current = new Date(d);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** Bộ gửi Web Push giả: ghi lại, không chạm mạng. `failWith` làm mọi lần gửi sau ném lỗi `{statusCode}`. */
export class FakePushSender implements PushSender {
  sent: { endpoint: string; payload: string; ttl: number }[] = [];
  failWith: number | null = null;
  async send(subscription: { endpoint: string }, payload: string, ttl: number): Promise<void> {
    if (this.failWith !== null) throw Object.assign(new Error(`push ${this.failWith}`), { statusCode: this.failWith });
    this.sent.push({ endpoint: subscription.endpoint, payload, ttl });
  }
}

export interface Ctx {
  app: NestExpressApplication;
  prisma: PrismaService;
  http(): ReturnType<typeof request.agent>;
  clock: FakeClock;
  push: FakePushSender;
  close(): Promise<void>;
}

/** Khởi động app với env đọc từ process.env (.env.test), cho phép ghi đè từng biến. */
export async function bootApp(overrides: Record<string, string> = {}): Promise<Ctx> {
  const env = loadEnv({ ...process.env, ...overrides });
  // Xóa Redis kiểm thử cả trước khi init: khóa còn sót từ tệp kiểm thử trước (ví dụ lệch đồng hồ demo) không lọt vào lúc khởi động.
  if (env.REDIS_URL.endsWith('/1')) {
    const r = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
    await r.flushdb().catch(() => undefined);
    r.disconnect();
  }
  const clock = new FakeClock();
  const push = new FakePushSender();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.register(env)] })
    .overrideProvider(CLOCK)
    .useValue(clock)
    .overrideProvider(WEB_PUSH_SENDER)
    .useValue(push)
    .overrideProvider(IDENTITY_KEYS)
    .useValue(await testIdentityKeys())
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, env);
  await app.init();
  // Redis kiểm thử (DB 1) bắt đầu sạch cho mỗi lần khởi động: không còn phiên hay bộ đếm cũ.
  if (env.REDIS_URL.endsWith('/1')) await app.get(RedisService).client.flushdb();
  return {
    app,
    prisma: app.get(PrismaService),
    http: () => request.agent(app.getHttpServer()),
    clock,
    push,
    close: () => app.close(),
  };
}

/** TRUNCATE mọi bảng (trừ bảng migrate). */
export async function resetDb(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

/**
 * Đăng nhập demo bằng mã truy cập kiểm thử, trả agent đã giữ cookie phiên. Mỗi lần dùng một IP giả riêng để không chạm
 * giới hạn thử. `ua`: trình duyệt nào; `over`: đăng nhập trên trình duyệt đang có phiên.
 */
let ipSeq = 0;
export async function loginAs(
  ctx: Ctx,
  email: string,
  { ua = '', over }: { ua?: string; over?: ReturnType<Ctx['http']> } = {},
) {
  const agent = over ?? ctx.http();
  agent.set('User-Agent', ua);
  const staff = email.startsWith('admin@') || email.startsWith('mod@');
  const passcode = staff ? process.env.DEMO_STAFF_PASSCODE : process.env.DEMO_PASSCODE;
  const res = await agent
    .post('/api/auth/demo')
    .set('X-Forwarded-For', `10.9.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`)
    .send({ email, passcode });
  if (res.status !== 200 && res.status !== 201)
    throw new Error(`loginAs(${email}) thất bại: ${res.status} ${res.text}`);
  return agent;
}

/** Nối socket tới app (tự listen cổng ngẫu nhiên lần đầu) bằng cookie phiên của agent. Không có agent → không gửi cookie. */
export async function socketAs(
  ctx: Ctx,
  agent?: ReturnType<typeof request.agent>,
  { origin, userId }: { origin?: string; userId?: string } = {},
): Promise<ClientSocket> {
  const server = ctx.app.getHttpServer();
  if (!server.listening) await ctx.app.listen(0, '127.0.0.1');
  const { port } = server.address() as { port: number };
  const jar = (agent as unknown as { jar?: { getCookies(a: object): { name: string; value: string }[] } } | undefined)
    ?.jar;
  const cookies = jar?.getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false }) ?? [];
  const socket = ioClient(`http://127.0.0.1:${port}`, {
    extraHeaders: {
      ...(cookies.length ? { cookie: cookies.map((c) => `${c.name}=${c.value}`).join('; ') } : {}),
      ...(origin ? { origin } : {}),
    },
    auth: { userId },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  return socket;
}

/** Giá trị cookie `sid` của agent đã đăng nhập. */
export function sidOf(agent: ReturnType<typeof request.agent>): string {
  const jar = (agent as unknown as { jar: { getCookies(a: object): { name: string; value: string }[] } }).jar;
  const c = jar
    .getCookies({ domain: '127.0.0.1', path: '/', secure: false, script: false })
    .find((x) => x.name === 'sid');
  if (!c) throw new Error('agent chưa có cookie sid');
  return decodeURIComponent(c.value);
}

/**
 * Dựng tình huống "cùng lúc" không trông vào may rủi: giữ khóa một dòng, chạy lần lượt từng việc trong `starts` và chờ
 * Postgres báo việc đó đã đợi khóa rồi mới chạy việc sau, làm `last` rồi mới nhả khóa.
 */
export async function whileLocked<T>(
  prisma: PrismaClient,
  table: 'CommunityPost' | 'Attachment' | 'Notification',
  id: string,
  starts: (() => Promise<T>)[],
  last: (tx: Prisma.TransactionClient) => Promise<unknown> = async () => undefined,
): Promise<T[]> {
  const running: Promise<T>[] = [];
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`SELECT 1 FROM "${table}" WHERE "id" = $1 FOR UPDATE`, id);
      for (const start of starts) {
        running.push(start());
        for (let i = 0; ; i++) {
          const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`
            SELECT count(*) AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`;
          if (Number(n) >= running.length) break;
          if (i === 200) throw new Error(`Chỉ có ${n}/${running.length} lệnh đợi khóa`);
          await new Promise((r) => setTimeout(r, 25));
        }
      }
      await last(tx);
    },
    { timeout: 20_000 },
  );
  return Promise.all(running);
}
