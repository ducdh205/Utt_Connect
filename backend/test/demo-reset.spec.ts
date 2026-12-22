import type { Queue } from 'bullmq';
import { CLOCK } from '../src/config/clock';
import { clearAppRedisKeys, DEMO_CLOCK_KEY } from '../src/config/demo-clock';
import { LIFECYCLE_QUEUE } from '../src/config/queues';
import { RedisService } from '../src/config/redis.service';
import { DemoClockSync } from '../src/services/demo/demo-clock-sync';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

describe('demo:reset giữ lịch BullMQ và đặt lại đồng hồ tua', () => {
  let ctx: Ctx;
  const redis = () => ctx.app.get(RedisService).client;

  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await redis().flushdb();
    ctx.clock.setOffsetDays(0);
  });

  it('clearAppRedisKeys xóa phiên, bộ đếm, khóa demo nhưng giữ lịch lặp của BullMQ', async () => {
    const queue = ctx.app.get<Queue>(LIFECYCLE_QUEUE);
    await queue.upsertJobScheduler('archive-due', { every: 3_600_000 }, { name: 'archive-due' });
    await redis().set('sess:abc', 'u1');
    await redis().sadd('usess:u1', 'abc');
    await redis().set('demo:ip:10.0.0.1', '3');
    await redis().set(DEMO_CLOCK_KEY, '14');
    await redis().set('ai:rate:u1', '1');

    const removed = await clearAppRedisKeys(redis());

    expect(removed).toBe(5);
    expect(await redis().keys('sess:*')).toEqual([]);
    expect(await redis().get(DEMO_CLOCK_KEY)).toBeNull();
    expect((await queue.getJobSchedulers()).map((s) => s.key)).toEqual(['archive-due']);
    await queue.removeJobScheduler('archive-due');
  });

  it('POST /api/dev/clock lưu lệch vào Redis; /api/health báo lệch; xóa khóa (demo:reset) → đồng bộ về 0', async () => {
    await makeFactories(ctx.prisma).user({ role: 'ADMIN', email: 'admin@demo.test' });
    const admin = await loginAs(ctx, 'admin@demo.test');
    expect((await admin.post('/api/dev/clock').send({ offsetDays: 14 })).status).toBe(200);
    expect(await redis().get(DEMO_CLOCK_KEY)).toBe('14');
    const h = await ctx.http().get('/api/health');
    expect(h.body).toMatchObject({ db: 'ok', redis: 'ok', clockOffsetDays: 14 });

    await clearAppRedisKeys(redis());
    await ctx.app.get(DemoClockSync).sync();
    expect((await ctx.http().get('/api/health')).body.clockOffsetDays).toBe(0);
    expect(ctx.clock.now().toISOString()).toBe('2026-12-08T03:00:00.000Z');
  });

  it('lệch còn trong Redis (API khởi động lại hoặc tiến trình khác đặt) → sync áp dụng; giá trị hỏng coi như 0', async () => {
    expect(ctx.app.get(CLOCK)).toBe(ctx.clock);
    await redis().set(DEMO_CLOCK_KEY, '3');
    await ctx.app.get(DemoClockSync).sync();
    expect(ctx.clock.getOffsetDays()).toBe(3);
    expect(ctx.clock.now().toISOString()).toBe('2026-12-11T03:00:00.000Z');
    await redis().set(DEMO_CLOCK_KEY, 'abc');
    await ctx.app.get(DemoClockSync).sync();
    expect(ctx.clock.getOffsetDays()).toBe(0);
  });

  it('DEMO_MODE=false → không có DemoClockSync, health không báo lệch', async () => {
    const off = await bootApp({ DEMO_MODE: 'false' });
    try {
      expect(() => off.app.get(DemoClockSync)).toThrow();
    } finally {
      await off.close();
    }
  });
});
