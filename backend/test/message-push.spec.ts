import { Logger } from '@nestjs/common';
import { type Job, type Queue, UnrecoverableError, type Worker } from 'bullmq';
import { loadEnv } from '../src/config/env';
import { NOTIFICATIONS_QUEUE, NOTIFICATIONS_QUEUE_NAME, startWorker } from '../src/config/queues';
import { RedisService } from '../src/config/redis.service';
import { deviceIdOf } from '../src/services/auth/session.service';
import { MembershipService } from '../src/services/chat/membership.service';
import { MessageActionsService } from '../src/services/chat/message-actions.service';
import { PushProcessor } from '../src/services/notifications/push.processor';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, sidOf, type Ctx } from './helpers';

type Agent = ReturnType<Ctx['http']>;
const SECRET = 'Mật khẩu wifi là 12345678';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('đẩy tin nhắn riêng ra màn hình', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let queue: Queue;
  let an: { id: string };
  let binh: { id: string };
  let asAn: Agent;
  let asBinh: Agent;
  let conv: string;
  let seq = 0;
  let worker: Worker | undefined;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    queue = ctx.app.get(NOTIFICATIONS_QUEUE);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await queue.obliterate({ force: true });
    ctx.push.sent = [];
    ctx.push.failWith = null;
    ctx.clock.set('2026-12-08T03:00:00Z'); // 10:00 giờ Việt Nam
    an = await f.user({ email: 'sv1@demo.test', name: 'Minh An' });
    binh = await f.user({ email: 'sv2@demo.test', name: 'Thanh Bình' });
    asAn = await loginAs(ctx, 'sv1@demo.test');
    asBinh = await loginAs(ctx, 'sv2@demo.test');
    for (const u of [an, binh])
      await ctx.prisma.pushSubscription.create({
        data: { userId: u.id, endpoint: `https://push.example/${u.id}`, p256dh: 'p', auth: 'a' },
      });
    conv = (await asAn.post('/api/conversations/direct').send({ userId: binh.id })).body.id;
    expect(conv).toBeTruthy();
  });
  afterEach(async () => {
    await worker?.close();
    worker = undefined;
    jest.restoreAllMocks();
  });

  const jobs = async () =>
    (await queue.getJobs(['waiting', 'delayed', 'active'])).filter((j) => j?.name === 'message-push');
  const until = async <T>(read: () => Promise<T | undefined | false>, what: string): Promise<T> => {
    for (let i = 0; i < 200; i++) {
      const got = await read();
      if (got) return got;
      await sleep(20);
    }
    throw new Error(`chờ mãi không thấy: ${what}`);
  };
  const post = async (agent: Agent, body = SECRET, conversationId = conv) => {
    const res = await agent
      .post(`/api/conversations/${conversationId}/messages`)
      .send({ clientId: `m-${++seq}`, body });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const waiting = () => until(async () => (await jobs())[0], 'job message-push');
  /** Gửi một tin rồi chờ job của nó. */
  const send = async (agent = asAn) => {
    const id = await post(agent);
    await waiting();
    return id;
  };
  /** Xử lý job đang chờ như worker làm; trả số lần đã đẩy ra máy. */
  const run = async (check?: (sent: Ctx['push']['sent']) => void) => {
    for (const job of await jobs()) {
      await ctx.app.get(PushProcessor).process(job as never);
      await job.remove();
    }
    check?.(ctx.push.sent);
    return ctx.push.sent.splice(0).length;
  };
  const read = (agent: Agent, userId: string, messageId: string) =>
    ctx.prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: conv, userId } },
      data: { lastReadMessageId: messageId },
    });
  const markKey = () => `dmpush:${conv}:${binh.id}`;
  const redis = () => ctx.app.get(RedisService).client;
  const startReal = (work: (job: Job) => Promise<unknown>) =>
    (worker = startWorker(NOTIFICATIONS_QUEUE_NAME, loadEnv(process.env), work));

  it('một tin: một job trễ 10 giây; người nhận được đẩy, không kèm nội dung, không thêm thông báo', async () => {
    await send();
    const [job, ...more] = await jobs();
    expect(more).toEqual([]);
    expect([job.opts.delay, job.data]).toEqual([10_000, { conversationId: conv, userId: binh.id }]);
    await ctx.app.get(PushProcessor).process(job as never);
    expect(ctx.push.sent.map((s) => [s.endpoint, JSON.parse(s.payload), s.ttl])).toEqual([
      [
        `https://push.example/${binh.id}`,
        {
          title: 'Minh An vừa nhắn cho bạn',
          body: '',
          url: `/chat/${conv}`,
          type: 'message.new',
          tag: `dm-${conv}`,
        },
        86_400,
      ],
    ]);
    expect(await ctx.prisma.notification.count()).toBe(0);
  });

  it('năm tin liền gộp thành một job; hai bên nhắn nhau thì mỗi người một job', async () => {
    for (let i = 0; i < 5; i++) await post(asAn);
    await waiting();
    await sleep(150);
    expect(await jobs()).toHaveLength(1);
    await post(asBinh);
    await until(async () => (await jobs()).length === 2, 'job thứ hai');
    expect((await jobs()).map((j) => j.data.userId).sort()).toEqual([an.id, binh.id].sort());
  });

  describe('không đẩy khi', () => {
    it('đã đọc trong lúc chờ, hoặc chính mình vừa trả lời', async () => {
      await read(asBinh, binh.id, await send());
      expect(await run()).toBe(0);
      await send();
      await post(asBinh);
      await until(async () => (await jobs()).length === 2, 'job của người kia');
      const mine = (await jobs()).find((j) => j.data.userId === binh.id);
      await ctx.app.get(PushProcessor).process(mine as never);
      expect(ctx.push.sent).toEqual([]);
    });

    it('tin đã thu hồi hoặc bị kiểm duyệt ẩn; còn tin khác chưa đọc thì vẫn đẩy', async () => {
      const id = await send();
      await ctx.app.get(MessageActionsService).recallMessage(an.id, id);
      expect(await run()).toBe(0);
      await ctx.app.get(MessageActionsService).hideMessage(await send());
      expect(await run()).toBe(0);
      const gone = await post(asAn);
      await send();
      await ctx.app.get(MessageActionsService).recallMessage(an.id, gone);
      expect(await run()).toBe(1);
    });

    it('đã tắt loại Tin nhắn riêng; tắt loại khác thì vẫn đẩy', async () => {
      const setLevel = (category: string, level: string) =>
        asBinh.patch('/api/me/notification-settings').send({ category, level }).expect(200);
      await send();
      await setLevel('MESSAGE', 'OFF');
      expect(await run()).toBe(0);
      await setLevel('MESSAGE', 'PUSH');
      await setLevel('GROUP', 'OFF');
      await send();
      expect(await run()).toBe(1);
    });

    it('đang giờ yên lặng; hết giờ thì tin mới lại đẩy', async () => {
      await ctx.prisma.user.update({ where: { id: binh.id }, data: { quietFrom: '22:00', quietTo: '06:00' } });
      ctx.clock.set('2026-12-08T16:30:00Z');
      await send();
      expect(await run()).toBe(0);
      ctx.clock.set('2026-12-08T23:00:00Z');
      await send();
      expect(await run()).toBe(1);
    });

    it.each(['người nhận chặn', 'người gửi chặn'])('vừa chặn nhau: %s', async (who) => {
      await send();
      const [blockerId, blockedId] = who === 'người nhận chặn' ? [binh.id, an.id] : [an.id, binh.id];
      await ctx.prisma.block.create({ data: { blockerId, blockedId } });
      expect(await run()).toBe(0);
    });

    it('đã rời hội thoại, hoặc hội thoại không còn', async () => {
      await send();
      const [job] = await jobs();
      await ctx.prisma.conversationMember.updateMany({ where: { userId: binh.id }, data: { leftAt: new Date() } });
      await ctx.app.get(PushProcessor).process(job as never);
      await ctx.prisma.conversation.delete({ where: { id: conv } });
      await ctx.app.get(PushProcessor).process(job as never);
      expect(ctx.push.sent).toEqual([]);
    });
  });

  it('đã đẩy mà chưa đọc thì 30 phút sau mới đẩy tiếp; đọc rồi thì tin mới đẩy ngay', async () => {
    await send();
    expect(await run()).toBe(1);
    const ttl = await redis().ttl(markKey());
    expect(ttl).toBeGreaterThan(1790);
    expect(ttl).toBeLessThanOrEqual(1800);
    await send();
    expect(await run()).toBe(0);
    // Không đẩy thì không tính lại 30 phút từ đầu.
    await redis().expire(markKey(), 60);
    await send();
    expect(await run()).toBe(0);
    expect(await redis().ttl(markKey())).toBeLessThanOrEqual(60);
    await redis().del(markKey()); // đã qua 30 phút
    await read(asBinh, binh.id, await send());
    await send();
    expect(await run()).toBe(1);
    await read(asBinh, binh.id, await post(asAn));
    await send();
    expect(await run()).toBe(1);
  });

  it('không có máy nào nhận được thì không tính là đã đẩy', async () => {
    await send();
    ctx.push.failWith = 500;
    expect(await run()).toBe(0);
    expect(await redis().exists(markKey())).toBe(0);
    ctx.push.failWith = null;
    await send();
    expect(await run()).toBe(1);
  });

  it('máy hết phiên: chỉ nhận lời đăng nhập lại, không tính là đã đẩy; đăng nhập lại thì tin sau được đẩy', async () => {
    const bind = (deviceId: string) =>
      ctx.prisma.pushSubscription.updateMany({ where: { userId: binh.id }, data: { deviceId, endedAt: null } });
    await bind('phien-da-mat');
    await send();
    await run((sent) => expect(sent.map((s) => JSON.parse(s.payload).url)).toEqual(['/login']));
    expect(await redis().exists(markKey())).toBe(0);
    await bind(deviceIdOf(sidOf(asBinh)));
    await send();
    await run((sent) => expect(sent.map((s) => JSON.parse(s.payload).title)).toEqual(['Minh An vừa nhắn cho bạn']));
    expect(await redis().exists(markKey())).toBe(1);
  });

  it('kênh lớp và chat lớp không có job này', async () => {
    const lecturer = await f.user({ role: 'LECTURER', email: 'gv1@demo.test' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(an.id, section.id);
    await f.enroll(binh.id, section.id);
    await ctx.app.get(MembershipService).syncSectionMembers(section.id);
    const gv = await loginAs(ctx, 'gv1@demo.test');
    for (const { id } of await ctx.prisma.conversation.findMany({ where: { sectionId: section.id } }))
      await post(gv, 'Chào lớp', id);
    await sleep(200);
    expect(await jobs()).toEqual([]);
  });

  it('hàng đợi hỏng thì gửi tin vẫn 201; nhật ký không có chữ nào của tin nhắn', async () => {
    const logged: unknown[] = [];
    for (const level of ['error', 'warn', 'log', 'debug'] as const)
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => void logged.push(args));
    jest.spyOn(queue, 'add').mockRejectedValueOnce(new Error('Redis hỏng'));
    await post(asAn);
    await until(async () => logged.length > 0, 'dòng nhật ký');
    await send();
    ctx.push.failWith = 500;
    await run();
    expect(JSON.stringify(logged)).toContain('Redis hỏng');
    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });

  describe('chạy qua worker thật', () => {
    const process = (job: Job) => ctx.app.get(PushProcessor).process(job as never);
    const finished = (event: 'completed' | 'failed') =>
      new Promise<void>((ok) => worker!.once(event as 'completed', () => ok()));

    it('xong một lượt, hoặc hỏng hẳn, thì tin mới vẫn tạo được job', async () => {
      startReal(process);
      await send();
      const done = finished('completed');
      await (await waiting()).promote();
      await done;
      expect(ctx.push.sent).toHaveLength(1);
      await until(async () => (await jobs()).length === 0, 'job cũ được gỡ');
      await send();
      expect(await jobs()).toHaveLength(1);
      await worker!.close();

      startReal(async () => {
        throw new UnrecoverableError('hỏng hẳn');
      });
      const failed = finished('failed');
      await (await waiting()).promote();
      await failed;
      await until(async () => (await jobs()).length === 0, 'job hỏng rời hàng chờ');
      await send();
      expect(await jobs()).toHaveLength(1);
    });

    it('tin tới đúng lúc job đang chạy: chạy xong thì có job mới, trễ 10 giây như thường', async () => {
      let release!: () => void;
      const gate = new Promise<void>((ok) => (release = ok));
      let entered!: () => void;
      const started = new Promise<void>((ok) => (entered = ok));
      startReal(async (job) => {
        // Đã xem xong và quyết định không đẩy (tin đầu đã đọc), nhưng job chưa kết thúc.
        await process(job);
        entered();
        await gate;
      });
      await read(asBinh, binh.id, await send());
      const old = await waiting();
      const done = finished('completed');
      await old.promote();
      await started;
      expect(ctx.push.sent).toEqual([]);
      await post(asAn);
      await post(asAn);
      await sleep(200);
      expect((await jobs()).map((j) => j.id)).toEqual([old.id]);
      release();
      await done;
      const next = await until(async () => (await jobs()).find((j) => j.id !== old.id), 'job cho tin mới');
      expect([await jobs(), next.opts.delay, await next.getState()]).toEqual([[expect.anything()], 10_000, 'delayed']);
      await process(next);
      expect(ctx.push.sent).toHaveLength(1);
    });
  });
});
