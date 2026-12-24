import { SOCKET_EVENTS, type NotificationDto, type ReadersDto } from '@utt/shared';
import type { Queue } from 'bullmq';
import type { Socket } from 'socket.io-client';
import { NOTIFICATIONS_QUEUE } from '../src/config/queues';
import { DeadlinesService } from '../src/services/classes/deadlines.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { ReadReceiptsService } from '../src/services/chat/read-receipts.service';
import { NotificationsService } from '../src/services/notifications/notifications.service';
import { PushProcessor } from '../src/services/notifications/push.processor';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, socketAs, type Ctx } from './helpers';

const connected = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('connect_error', reject);
  });
const once = <T>(s: Socket, ev: string, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    s.once(ev, (d: T) => resolve(d));
    setTimeout(() => reject(new Error(`không nhận được ${ev}`)), ms);
  });

describe('thông báo, kênh Thông báo của lớp, Web Push', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let notifications: NotificationsService;
  let queue: Queue;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    notifications = ctx.app.get(NotificationsService);
    queue = ctx.app.get(NOTIFICATIONS_QUEUE);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await queue.obliterate({ force: true });
    ctx.push.sent = [];
    ctx.push.failWith = null;
  });
  afterEach(() => {
    while (sockets.length) sockets.pop()!.close();
  });

  async function setup() {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv@demo.test', name: 'Giảng Viên A' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const stranger = await f.user({ email: 'la@demo.test', name: 'Người Lạ' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(sv1.id, section.id);
    await f.enroll(sv2.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const ann = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'ANNOUNCEMENT' } });
    const chat = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } });
    return { lecturer, sv1, sv2, stranger, section, ann, chat };
  }

  it('SV đăng vào ANNOUNCEMENT → 403; giảng viên đăng → 201, cả lớp (trừ giảng viên) có Notification', async () => {
    const { lecturer, sv1, sv2, section, ann } = await setup();
    const svAgent = await loginAs(ctx, 'sv1@demo.test');
    const denied = await svAgent.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'a-1', body: 'em xin phép' });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('FORBIDDEN');
    expect(await ctx.prisma.notification.count()).toBe(0);

    const gv = await loginAs(ctx, 'gv@demo.test');
    const ok = await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'a-2', body: 'Thứ Hai nộp bài' });
    expect(ok.status).toBe(201);
    for (let i = 0; i < 40 && (await ctx.prisma.notification.count()) < 2; i++) await new Promise((r) => setTimeout(r, 50));
    const rows = await ctx.prisma.notification.findMany({ orderBy: { userId: 'asc' } });
    expect(rows.map((r) => r.userId).sort()).toEqual([sv1.id, sv2.id].sort());
    expect(rows.every((r) => r.type === 'announcement.new')).toBe(true);
    expect(rows[0].payload).toMatchObject({ url: `/classes/${section.id}?tab=announcements`, body: 'Thứ Hai nộp bài' });
    expect(rows.some((r) => r.userId === lecturer.id)).toBe(false);
    // kênh trò chuyện thường vẫn gửi được
    const chatOk = await svAgent.post(`/api/conversations/${(await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId: section.id, type: 'SECTION' } })).id}/messages`).send({ clientId: 'c-1', body: 'ok' });
    expect(chatOk.status).toBe(201);
  });

  it('danh sách chưa đọc giảm khi SV mở (message:read)', async () => {
    const { sv1, sv2, ann } = await setup();
    const gv = await loginAs(ctx, 'gv@demo.test');
    const posted = await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'a-1', body: 'Thông báo 1' });
    const url = `/api/conversations/${ann.id}/messages/${posted.body.id}/reads`;

    const before: ReadersDto = (await gv.get(url).expect(200)).body;
    expect(before.read).toEqual([]);
    expect(before.unread.map((u) => u.id).sort()).toEqual([sv1.id, sv2.id].sort());
    expect(before.unread[0]).toEqual({ id: expect.any(String), name: expect.any(String), studentCode: null });

    await ctx.app.get(ReadReceiptsService).markRead(sv1.id, ann.id, posted.body.id);
    const after: ReadersDto = (await gv.get(url).expect(200)).body;
    expect(after.read.map((u) => u.id)).toEqual([sv1.id]);
    expect(after.unread.map((u) => u.id)).toEqual([sv2.id]);

    // đọc đến tin mới hơn thì tin cũ cũng tính là đã đọc
    const second = await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'a-2', body: 'Thông báo 2' });
    await ctx.app.get(ReadReceiptsService).markRead(sv2.id, ann.id, second.body.id);
    const old: ReadersDto = (await gv.get(url).expect(200)).body;
    expect(old.read.map((u) => u.id).sort()).toEqual([sv1.id, sv2.id].sort());
    const newer: ReadersDto = (await gv.get(`/api/conversations/${ann.id}/messages/${second.body.id}/reads`).expect(200)).body;
    expect(newer.read.map((u) => u.id)).toEqual([sv2.id]);
  });

  it('danh sách đã đọc chỉ giảng viên của lớp xem được', async () => {
    const { ann } = await setup();
    const gv = await loginAs(ctx, 'gv@demo.test');
    const posted = await gv.post(`/api/conversations/${ann.id}/messages`).send({ clientId: 'a-1', body: 'x' });
    const url = `/api/conversations/${ann.id}/messages/${posted.body.id}/reads`;
    expect((await (await loginAs(ctx, 'sv1@demo.test')).get(url)).status).toBe(403);
    await f.user({ role: 'LECTURER', email: 'gv2@demo.test' });
    expect((await (await loginAs(ctx, 'gv2@demo.test')).get(url)).status).toBe(403);
    expect((await (await loginAs(ctx, 'la@demo.test')).get(url)).status).toBe(403);
  });

  it('GET /notifications, đánh dấu đã đọc, không đọc được của người khác', async () => {
    const { sv1, sv2 } = await setup();
    await notifications.notify([sv1.id, sv1.id, sv2.id], 'demo.ping', { title: 'Chào', body: 'nội dung', url: '/x' });
    expect(await ctx.prisma.notification.count()).toBe(2); // trùng id chỉ tính một

    const a1 = await loginAs(ctx, 'sv1@demo.test');
    const list = (await a1.get('/api/notifications').expect(200)).body as { items: NotificationDto[]; nextCursor: string | null; unreadCount: number };
    expect(list.items).toHaveLength(1);
    expect(list.unreadCount).toBe(1);
    expect(list.items[0]).toMatchObject({ type: 'demo.ping', readAt: null, payload: { url: '/x' } });

    const other = await ctx.prisma.notification.findFirstOrThrow({ where: { userId: sv2.id } });
    expect((await a1.post(`/api/notifications/${other.id}/read`)).status).toBe(404);

    await a1.post(`/api/notifications/${list.items[0].id}/read`).expect(200);
    const again = (await a1.get('/api/notifications').expect(200)).body;
    expect(again.unreadCount).toBe(0);
    expect(again.items[0].readAt).not.toBeNull();
    expect((await ctx.prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt).toBeNull();
    expect((await ctx.http().get('/api/notifications')).status).toBe(401);
  });

  it('phân trang notifications theo cursor', async () => {
    const { sv1 } = await setup();
    for (let i = 0; i < 5; i++) await notifications.notify([sv1.id], 'demo.n', { title: `T${i}`, body: '', url: '/' });
    const a = await loginAs(ctx, 'sv1@demo.test');
    const p1 = (await a.get('/api/notifications?limit=3').expect(200)).body;
    expect(p1.items).toHaveLength(3);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await a.get(`/api/notifications?limit=3&cursor=${p1.nextCursor}`).expect(200)).body;
    expect(p2.items).toHaveLength(2);
    expect(p2.nextCursor).toBeNull();
    expect(new Set([...p1.items, ...p2.items].map((i: NotificationDto) => i.id)).size).toBe(5);
  });

  it('notify phát notification:new tới socket của người nhận và đưa job push vào hàng đợi', async () => {
    const { sv1, sv2 } = await setup();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const s = await socketAs(ctx, agent);
    sockets.push(s);
    await connected(s);
    const got = once<NotificationDto>(s, SOCKET_EVENTS.serverToClient.notificationNew);
    await notifications.notify([sv1.id, sv2.id], 'demo.ping', { title: 'Chào', body: 'b', url: '/n' });
    const dto = await got;
    expect(dto).toMatchObject({ type: 'demo.ping', readAt: null, payload: { title: 'Chào' } });
    const jobs = await queue.getJobs(['waiting', 'delayed', 'active']);
    expect(jobs).toHaveLength(2);
    expect(jobs.map((j) => j.name)).toEqual(['push', 'push']);
    expect(jobs.map((j) => j.data.userId).sort()).toEqual([sv1.id, sv2.id].sort());
    expect(jobs[0].data.notificationId).toEqual(expect.any(String));
  });

  it('subscribe/unsubscribe và vapid-key', async () => {
    await setup();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const key = (await a.get('/api/push/vapid-key').expect(200)).body;
    expect(key.publicKey).toBe(process.env.VAPID_PUBLIC_KEY);
    expect((await a.post('/api/push/subscribe').send({ endpoint: 'nope' })).status).toBe(422);
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
    await a.post('/api/push/subscribe').send(sub).expect(200);
    await a.post('/api/push/subscribe').send(sub).expect(200); // idempotent
    expect(await ctx.prisma.pushSubscription.count()).toBe(1);
    await a.delete('/api/push/subscribe').send({ endpoint: sub.endpoint }).expect(200);
    expect(await ctx.prisma.pushSubscription.count()).toBe(0);
  });

  it('endpoint phải là https tới dịch vụ đẩy đã biết (chặn SSRF tới mạng nội bộ)', async () => {
    await setup();
    const a = await loginAs(ctx, 'sv1@demo.test');
    const keys = { p256dh: 'p', auth: 'a' };
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://localhost:9000/bucket',
      'https://172.17.0.1:4000/api',
      'https://push.example/abc',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com.example/x',
      'https://notfcm.googleapis.com/x',
    ]) {
      const res = await a.post('/api/push/subscribe').send({ endpoint, keys });
      expect([endpoint, res.status]).toEqual([endpoint, 422]);
      expect(res.body.message).toMatch(/\S/);
    }
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/x',
      'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://db5p.notify.windows.com/w/?token=x',
      'https://web.push.apple.com/x',
      'https://api.push.apple.com/x',
    ]) {
      expect([endpoint, (await a.post('/api/push/subscribe').send({ endpoint, keys })).status]).toEqual([endpoint, 200]);
    }
  });

  it('PushProcessor gửi payload tới mọi subscription của người nhận', async () => {
    const { sv1 } = await setup();
    await ctx.prisma.pushSubscription.create({ data: { userId: sv1.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' } });
    await notifications.notify([sv1.id], 'demo.ping', { title: 'Chào', body: 'b', url: '/n' });
    const [job] = await queue.getJobs(['waiting']);
    await ctx.app.get(PushProcessor).process(job as never);
    expect(ctx.push.sent).toHaveLength(1);
    expect(JSON.parse(ctx.push.sent[0].payload)).toMatchObject({ title: 'Chào', body: 'b', url: '/n' });
  });

  describe('nhắc hạn nộp gặp giờ yên lặng', () => {
    const NIGHT = '2026-12-08T16:00:00Z'; // 23:00 giờ Việt Nam
    const MORNING = '2026-12-08T23:00:00Z'; // 06:00
    const HOUR = 3_600_000;
    const pending = () => queue.getJobs(['waiting', 'delayed', 'active']);
    const run = async (job: unknown) => {
      await ctx.app.get(PushProcessor).process(job as never);
      return ctx.push.sent.splice(0);
    };
    /** Một sinh viên yên lặng 22:00 đến 06:00, một hạn nộp, nhắc lúc 23:00. */
    async function remind(dueAt: string) {
      const { sv1, sv2, section, lecturer } = await setup();
      await ctx.prisma.enrollment.deleteMany({ where: { userId: sv2.id } });
      await ctx.prisma.user.update({ where: { id: sv1.id }, data: { quietFrom: '22:00', quietTo: '06:00' } });
      await ctx.prisma.pushSubscription.create({
        data: { userId: sv1.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
      });
      ctx.clock.set(NIGHT);
      const deadlines = ctx.app.get(DeadlinesService);
      const deadline = await deadlines.createDeadline(section.id, lecturer.id, {
        title: 'Bài 1',
        kind: 'SUBMISSION',
        dueAt: new Date(dueAt),
      });
      expect(await deadlines.sendDueReminders(ctx.clock.now())).toBe(1);
      expect(await ctx.prisma.notification.count({ where: { userId: sv1.id } })).toBe(1);
      return { sv1, deadline };
    }
    afterEach(() => ctx.clock.set('2026-12-08T03:00:00Z'));

    it('hạn 09:00: chờ đúng 7 giờ rồi đẩy, máy đẩy giữ tới lúc hết hạn', async () => {
      await remind('2026-12-09T02:00:00Z');
      const [job, ...more] = await pending();
      expect([job.opts.delay, more]).toEqual([7 * HOUR, []]);
      ctx.clock.set(MORNING);
      expect((await run(job)).map((s) => s.ttl)).toEqual([10_800]);
    });

    it('hạn 05:00 hoặc đúng 06:00, trước khi hết giờ yên lặng: không có job', async () => {
      await remind('2026-12-08T22:00:00Z');
      expect(await pending()).toEqual([]);
      await resetDb(ctx.prisma);
      await remind(MORNING);
      expect(await pending()).toEqual([]);
    });

    it('trong lúc chờ: đã đọc, hạ mức, hạn bị đổi, bị xóa, hoặc đã quá hạn thì không đẩy', async () => {
      const { sv1, deadline } = await remind('2026-12-09T02:00:00Z');
      const [job] = await pending();
      ctx.clock.set(MORNING);
      await ctx.prisma.notification.updateMany({ data: { readAt: new Date() } });
      expect(await run(job)).toEqual([]);
      await ctx.prisma.notification.updateMany({ data: { readAt: null } });

      await ctx.prisma.notifySetting.create({ data: { userId: sv1.id, category: 'DEADLINE', level: 'APP' } });
      expect(await run(job)).toEqual([]);
      await ctx.prisma.notifySetting.deleteMany();

      ctx.clock.set('2026-12-09T02:00:00Z');
      expect(await run(job)).toEqual([]);
      ctx.clock.set(MORNING);

      await ctx.prisma.deadline.update({
        where: { id: deadline.id },
        data: { dueAt: new Date('2026-12-10T02:00:00Z') },
      });
      expect(await run(job)).toEqual([]);
      await ctx.prisma.deadline.update({
        where: { id: deadline.id },
        data: { dueAt: new Date('2026-12-09T02:00:00Z') },
      });
      expect(await run(job)).toHaveLength(1);
      await ctx.prisma.deadline.delete({ where: { id: deadline.id } });
      expect(await run(job)).toEqual([]);
    });

    it('vừa kéo dài giờ yên lặng thì hoãn tiếp; kéo qua hạn nộp thì thôi', async () => {
      const { sv1 } = await remind('2026-12-09T02:00:00Z');
      const [job] = await pending();
      await job.remove();
      ctx.clock.set(MORNING);
      await ctx.prisma.user.update({ where: { id: sv1.id }, data: { quietTo: '08:00' } });
      expect(await run(job)).toEqual([]);
      const [again, ...more] = await pending();
      expect([again.opts.delay, again.data, more]).toEqual([2 * HOUR, job.data, []]);
      await again.remove();
      await ctx.prisma.user.update({ where: { id: sv1.id }, data: { quietTo: '10:00' } });
      expect(await run(again)).toEqual([]);
      expect(await pending()).toEqual([]);
    });

    it('loại khác rơi vào giờ yên lặng: không chờ, không đẩy bù; ngoài giờ thì máy đẩy giữ 24 giờ', async () => {
      const { sv1 } = await remind('2026-12-08T22:00:00Z');
      await notifications.notify([sv1.id], 'announcement.new', { title: 'a', body: 'b', url: '/' });
      expect(await pending()).toEqual([]);
      ctx.clock.set(MORNING);
      await notifications.notify([sv1.id], 'announcement.new', { title: 'a', body: 'b', url: '/' });
      const [job] = await pending();
      ctx.clock.set(NIGHT);
      expect(await run(job)).toEqual([]);
      expect(await pending()).toHaveLength(1);
      ctx.clock.set(MORNING);
      expect((await run(job)).map((s) => s.ttl)).toEqual([86_400]);
    });
  });

  it('push trả 410 (hoặc 404) → subscription bị xóa; lỗi khác thì giữ', async () => {
    const { sv1 } = await setup();
    await ctx.prisma.pushSubscription.create({ data: { userId: sv1.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' } });
    await notifications.notify([sv1.id], 'demo.ping', { title: 'Chào', body: 'b', url: '/n' });
    const [job] = await queue.getJobs(['waiting']);
    const proc = ctx.app.get(PushProcessor);

    ctx.push.failWith = 500;
    await proc.process(job as never);
    expect(await ctx.prisma.pushSubscription.count()).toBe(1);

    ctx.push.failWith = 410;
    await proc.process(job as never);
    expect(await ctx.prisma.pushSubscription.count()).toBe(0);

    await ctx.prisma.pushSubscription.create({ data: { userId: sv1.id, endpoint: 'https://push.example/2', p256dh: 'p', auth: 'a' } });
    ctx.push.failWith = 404;
    await proc.process(job as never);
    expect(await ctx.prisma.pushSubscription.count()).toBe(0);
  });
});
