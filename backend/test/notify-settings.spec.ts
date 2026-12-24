import { categoryOf, SOCKET_EVENTS, type NotificationDto } from '@utt/shared';
import type { Queue } from 'bullmq';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { Client } from 'pg';
import type { Socket } from 'socket.io-client';
import ts from 'typescript';
import { NOTIFICATIONS_QUEUE } from '../src/config/queues';
import { NotificationsService } from '../src/services/notifications/notifications.service';
import { PushProcessor } from '../src/services/notifications/push.processor';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, socketAs, type Ctx } from './helpers';

const SETTINGS = '/api/me/notification-settings';
const PAYLOAD = { title: 'Chào', body: 'b', url: '/n' };
const ALL_PUSH = {
  CLASS: 'PUSH',
  DEADLINE: 'PUSH',
  COMMENT: 'PUSH',
  REACTION: 'PUSH',
  QA: 'PUSH',
  GROUP: 'PUSH',
  MESSAGE: 'PUSH',
};

/** Mọi loại thông báo mà mã đang gửi, và nhóm của nó. null: luôn báo ra màn hình, không ai tắt được. */
const TYPES: Record<string, string | null> = {
  'announcement.new': 'CLASS',
  'section.closing': 'CLASS',
  'section.reopened': 'CLASS',
  'section.archived': 'CLASS',
  'section.end_reminder': 'CLASS',
  'deadline.due': 'DEADLINE',
  'post.commented': 'COMMENT',
  'post.reacted': 'REACTION',
  'question.answered': 'QA',
  'answer.accepted': 'QA',
  'course.review_invite': 'QA',
  'group.invited': 'GROUP',
  'group.requested': 'GROUP',
  'group.approved': 'GROUP',
  'group.post_pending': 'GROUP',
  'group.post_approved': 'GROUP',
  'group.post_rejected': 'GROUP',
  'group.post_new': 'GROUP',
  'group.role': null,
  'user.restricted': null,
  'user.unrestricted': null,
};
const typesOf = (category: string) => Object.keys(TYPES).filter((t) => TYPES[t] === category);

describe('chọn mức cho từng loại thông báo', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let notifications: NotificationsService;
  let queue: Queue;
  let sv1: { id: string };
  let sv2: { id: string };
  let a1: Awaited<ReturnType<typeof loginAs>>;
  let socket: Socket | undefined;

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
    sv1 = await f.user({ email: 'sv1@demo.test' });
    sv2 = await f.user({ email: 'sv2@demo.test' });
    a1 = await loginAs(ctx, 'sv1@demo.test');
  });
  afterEach(() => {
    socket?.close();
    socket = undefined;
    jest.restoreAllMocks();
  });

  const set = (category: unknown, level: unknown, agent = a1) =>
    agent.patch(SETTINGS).send({ category, level } as object);
  const levels = async (agent = a1) => (await agent.get(SETTINGS).expect(200)).body.levels;
  const saved = (userId: string) => ctx.prisma.notifySetting.findMany({ where: { userId } });
  const inApp = async (userId: string) =>
    (await ctx.prisma.notification.findMany({ where: { userId } })).map((n) => n.type).sort();
  const jobs = () => queue.getJobs(['waiting', 'delayed', 'active']);
  /** Loại của các thông báo đang chờ đẩy cho người này. */
  const queued = async (userId: string) => {
    const ids = (await jobs()).filter((j) => j.data.userId === userId).map((j) => j.data.notificationId);
    return (await ctx.prisma.notification.findMany({ where: { id: { in: ids } } })).map((n) => n.type).sort();
  };
  const turnEverythingOff = async () => {
    for (const c of ['CLASS', 'DEADLINE']) await set(c, 'APP').expect(200);
    for (const c of ['COMMENT', 'REACTION', 'QA', 'GROUP', 'MESSAGE']) await set(c, 'OFF').expect(200);
  };

  it('chưa chỉnh gì: mọi loại đều báo ra màn hình, không lưu dòng nào', async () => {
    expect((await a1.get(SETTINGS).expect(200)).body).toEqual({ levels: ALL_PUSH, groups: [] });
    expect(await saved(sv1.id)).toEqual([]);
    for (const type of Object.keys(TYPES)) await notifications.notify([sv1.id], type, PAYLOAD);
    expect(await inApp(sv1.id)).toEqual(Object.keys(TYPES).sort());
    expect(await queued(sv1.id)).toEqual(Object.keys(TYPES).sort());
  });

  it('chưa đăng nhập → 401', async () => {
    expect((await ctx.http().get(SETTINGS)).status).toBe(401);
    expect((await ctx.http().patch(SETTINGS).send({ category: 'QA', level: 'OFF' })).status).toBe(401);
  });

  it.each([
    ['CLASS', ['PUSH', 'APP']],
    ['DEADLINE', ['PUSH', 'APP']],
    ['COMMENT', ['PUSH', 'APP', 'OFF']],
    ['REACTION', ['PUSH', 'APP', 'OFF']],
    ['QA', ['PUSH', 'APP', 'OFF']],
    ['GROUP', ['PUSH', 'APP', 'OFF']],
  ])('%s ở từng mức: đúng số dòng, số lần đẩy và tin trên socket', async (category, allowed) => {
    const types = typesOf(category);
    socket = await socketAs(ctx, a1);
    const seen: string[] = [];
    socket.on(SOCKET_EVENTS.serverToClient.notificationNew, (n: NotificationDto) => seen.push(n.type));
    await new Promise<void>((ok, fail) => socket!.once('connect', ok).once('connect_error', fail));

    for (const level of allowed) {
      await ctx.prisma.notification.deleteMany();
      await queue.obliterate({ force: true });
      seen.length = 0;
      expect((await set(category, level).expect(200)).body.levels).toEqual({ ...ALL_PUSH, [category]: level });
      for (const type of types) await notifications.notify([sv1.id], type, PAYLOAD);
      // Loại không tắt được gửi sau cùng: nó tới nơi thì mọi tin trước đó cũng đã tới.
      await notifications.notify([sv1.id], 'loai.cuoi', PAYLOAD);
      for (let i = 0; i < 60 && !seen.includes('loai.cuoi'); i++) await new Promise((r) => setTimeout(r, 25));

      const kept = level === 'OFF' ? [] : types;
      expect([level, seen]).toEqual([level, [...kept, 'loai.cuoi']]);
      expect([level, await inApp(sv1.id)]).toEqual([level, [...kept, 'loai.cuoi'].sort()]);
      const pushed = level === 'PUSH' ? types : [];
      expect([level, await queued(sv1.id)]).toEqual([level, [...pushed, 'loai.cuoi'].sort()]);
    }
  });

  it('chọn lại Báo ra màn hình thì về mặc định, không để lại dòng nào', async () => {
    await set('QA', 'OFF').expect(200);
    expect(await saved(sv1.id)).toEqual([{ userId: sv1.id, category: 'QA', level: 'OFF' }]);
    await set('QA', 'APP').expect(200);
    expect(await saved(sv1.id)).toEqual([{ userId: sv1.id, category: 'QA', level: 'APP' }]);
    await set('QA', 'PUSH').expect(200);
    await set('QA', 'PUSH').expect(200);
    expect(await saved(sv1.id)).toEqual([]);
  });

  it('mức không có ở loại đó → 422 kèm lý do, không lưu gì', async () => {
    for (const category of ['CLASS', 'DEADLINE']) {
      const res = await set(category, 'OFF');
      expect([category, res.status, res.body.message]).toEqual([
        category,
        422,
        'Loại thông báo này không tắt hẳn được.',
      ]);
    }
    const res = await set('MESSAGE', 'APP');
    expect([res.status, res.body.message]).toEqual([422, 'Loại thông báo này không có mức đó.']);
    await set('MESSAGE', 'OFF').expect(200);
    expect(await levels()).toEqual({ ...ALL_PUSH, MESSAGE: 'OFF' });
  });

  it('dữ liệu lạ → 422, không lưu gì', async () => {
    const wrong = ['', 'qa', 'KHAC', 'a\u0000b', '\u0000', '__proto__', 'constructor', null, 5, true, [], ['QA'], {}];
    for (const value of wrong) {
      expect(['loại', value, (await set(value, 'OFF')).status]).toEqual(['loại', value, 422]);
      expect(['mức', value, (await set('QA', value)).status]).toEqual(['mức', value, 422]);
    }
    for (const body of [{}, [], [{ category: 'QA', level: 'OFF' }], { category: 'QA' }, { level: 'OFF' }]) {
      const res = await a1.patch(SETTINGS).send(body);
      expect([body, res.status]).toEqual([body, 422]);
      expect(res.body.message).toMatch(/\S/);
    }
    expect((await a1.patch(SETTINGS)).status).toBe(422);
    expect((await a1.patch(SETTINGS).type('text').send('QA')).status).toBe(422);
    expect((await a1.patch(SETTINGS).type('json').send('null')).status).toBeLessThan(500);
    expect((await a1.patch(SETTINGS).type('json').send('{')).status).toBeLessThan(500);
    expect(await ctx.prisma.notifySetting.count()).toBe(0);
  });

  it('chỉ đổi của mình: gửi kèm userId của người khác cũng không ảnh hưởng họ', async () => {
    await a1.patch(SETTINGS).send({ category: 'QA', level: 'OFF', userId: sv2.id }).expect(200);
    expect(await saved(sv2.id)).toEqual([]);
    expect(await levels(await loginAs(ctx, 'sv2@demo.test'))).toEqual(ALL_PUSH);
  });

  it('nhiều người nhận: ai tắt thì không nhận, ai chỉ xem trong ứng dụng thì không bị đẩy', async () => {
    const sv3 = await f.user();
    await set('GROUP', 'OFF').expect(200);
    await set('GROUP', 'APP', await loginAs(ctx, 'sv2@demo.test')).expect(200);
    await notifications.notify([sv1.id, sv2.id, sv3.id], 'group.post_pending', PAYLOAD);
    expect([await inApp(sv1.id), await inApp(sv2.id), await inApp(sv3.id)]).toEqual([
      [],
      ['group.post_pending'],
      ['group.post_pending'],
    ]);
    expect((await jobs()).map((j) => j.data.userId)).toEqual([sv3.id]);
  });

  it('gửi cho cả lớp tốn số truy vấn như gửi cho một người', async () => {
    const many = await Promise.all(Array.from({ length: 60 }, () => f.user()));
    await ctx.prisma.notifySetting.createMany({
      data: many.slice(0, 20).map((u) => ({ userId: u.id, category: 'CLASS' as const, level: 'APP' as const })),
    });
    const query = jest.spyOn(Client.prototype, 'query');
    const cost = async (ids: string[]) => {
      query.mockClear();
      await notifications.notify(ids, 'announcement.new', PAYLOAD);
      return query.mock.calls.length;
    };
    const one = await cost([sv1.id]);
    expect(one).toBeGreaterThan(0);
    expect(await cost(many.map((u) => u.id))).toBe(one);
    expect(await jobs()).toHaveLength(1 + 40);
  });

  it('job đã chờ sẵn rồi mới đổi mức: hết muốn đẩy thì không đẩy, vẫn muốn thì đẩy', async () => {
    await ctx.prisma.pushSubscription.create({
      data: { userId: sv1.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
    });
    await notifications.notify([sv1.id], 'post.commented', PAYLOAD);
    const [job] = await jobs();
    const run = () => ctx.app.get(PushProcessor).process(job as never);
    for (const level of ['APP', 'OFF']) {
      await set('COMMENT', level).expect(200);
      await run();
      expect([level, ctx.push.sent.length]).toEqual([level, 0]);
    }
    await set('COMMENT', 'PUSH').expect(200);
    await set('REACTION', 'OFF').expect(200);
    await run();
    expect(ctx.push.sent).toHaveLength(1);
    expect(await inApp(sv1.id)).toEqual(['post.commented']);
  });

  it('đổi cùng lúc: hai loại khác nhau còn cả hai, một loại mười lần thì còn đúng một dòng', async () => {
    const both = await Promise.all([set('QA', 'OFF'), set('GROUP', 'APP')]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await levels()).toEqual({ ...ALL_PUSH, QA: 'OFF', GROUP: 'APP' });

    const same = await Promise.all(Array.from({ length: 10 }, (_, i) => set('COMMENT', i % 2 ? 'OFF' : 'APP')));
    expect(same.map((r) => r.status)).toEqual(Array(10).fill(200));
    expect(await ctx.prisma.notifySetting.count({ where: { userId: sv1.id, category: 'COMMENT' } })).toBe(1);

    const mixed = await Promise.all(['OFF', 'PUSH', 'APP', 'PUSH', 'OFF', 'PUSH'].map((l) => set('REACTION', l)));
    expect(mixed.map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await ctx.prisma.notifySetting.count({ where: { userId: sv1.id, category: 'REACTION' } })).toBeLessThan(2);
  });

  it('tắt hết vẫn nhận và vẫn bị đẩy việc của tài khoản, vai trò trong nhóm và loại chưa xếp', async () => {
    await turnEverythingOff();
    await ctx.prisma.pushSubscription.create({
      data: { userId: sv1.id, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
    });
    const always = ['group.role', 'loai.moi', 'user.restricted', 'user.unrestricted'];
    for (const type of always) await notifications.notify([sv1.id], type, PAYLOAD);
    expect(await inApp(sv1.id)).toEqual(always);
    expect(await queued(sv1.id)).toEqual(always);
    for (const job of await jobs()) await ctx.app.get(PushProcessor).process(job as never);
    expect(ctx.push.sent.map((s) => JSON.parse(s.payload).type).sort()).toEqual(always);
  });

  it('xóa người dùng thì lựa chọn của họ mất theo', async () => {
    await ctx.prisma.notifySetting.create({ data: { userId: sv2.id, category: 'QA', level: 'OFF' } });
    await ctx.prisma.user.delete({ where: { id: sv2.id } });
    expect(await ctx.prisma.notifySetting.count()).toBe(0);
  });
});

describe('mọi loại thông báo gọi từ mã đều đã được xếp', () => {
  it('thêm loại mới thì phải thêm vào bảng TYPES ở đầu tệp này', () => {
    const { types, unreadable } = notifiedTypes(resolve(__dirname, '../src'));
    expect(unreadable).toEqual([]);
    expect(Object.fromEntries(types.map((t) => [t, categoryOf(t)]))).toEqual(TYPES);
  });
});

/**
 * Đọc mọi lời gọi `notify(người nhận, loại, ...)` trong `src`. Hàm nào nhận `loại` làm tham số rồi chuyển tiếp thì xét
 * tiếp những nơi gọi hàm đó. `unreadable`: chỗ không đọc ra được loại.
 */
function notifiedTypes(src: string) {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((p) => p.endsWith('.ts') && !p.startsWith('generated'))
    .map((p) => join(src, p))
    .map((p) => ts.createSourceFile(relative(src, p), readFileSync(p, 'utf8'), ts.ScriptTarget.ES2022, true));
  /** Tên hàm → vị trí của tham số loại. */
  const senders = new Map([['notify', 1]]);
  const types = new Set<string>();
  const unreadable: string[] = [];

  const read = (arg: ts.Expression | undefined, call: ts.CallExpression): void => {
    if (arg && ts.isStringLiteralLike(arg)) return void types.add(arg.text);
    if (arg && ts.isParenthesizedExpression(arg)) return read(arg.expression, call);
    if (arg && ts.isConditionalExpression(arg)) return [arg.whenTrue, arg.whenFalse].forEach((a) => read(a, call));
    const owner = ts.findAncestor(call, ts.isMethodDeclaration);
    const at = owner?.parameters.findIndex((p) => arg && p.name.getText() === arg.getText()) ?? -1;
    if (owner && at >= 0) senders.set(owner.name.getText(), at);
    else unreadable.push(`${call.getSourceFile().fileName}: ${call.getText().slice(0, 80)}`);
  };
  const visit = (node: ts.Node, name: string): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === name
    )
      read(node.arguments[senders.get(name)!], node);
    node.forEachChild((child) => visit(child, name));
  };
  // Map cho duyệt cả phần tử được thêm trong lúc duyệt.
  for (const name of senders.keys()) for (const file of files) visit(file, name);
  return { types: [...types].sort(), unreadable };
}
