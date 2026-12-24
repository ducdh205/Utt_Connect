import { SOCKET_EVENTS, type NotificationDto } from '@utt/shared';
import type { Queue } from 'bullmq';
import { Client } from 'pg';
import type { Socket } from 'socket.io-client';
import { loadEnv } from '../src/config/env';
import { NOTIFICATIONS_QUEUE, NOTIFICATIONS_QUEUE_NAME, startWorker } from '../src/config/queues';
import { NotificationsService } from '../src/services/notifications/notifications.service';
import { PushProcessor } from '../src/services/notifications/push.processor';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, socketAs, whileLocked, type Ctx } from './helpers';

type Agent = ReturnType<Ctx['http']>;
const PEOPLE = ['leader', 'deputy', 'member', 'outsider'] as const;
type Who = (typeof PEOPLE)[number];
type Level = 'ALL' | 'RELATED' | 'OFF';
const SETTINGS = '/api/me/notification-settings';

describe('hội nhóm: chọn thông báo cho từng nhóm', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let queue: Queue;
  const as = {} as Record<Who, Agent>;
  const ids = {} as Record<Who, string>;
  let socket: Socket | undefined;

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
    for (const [i, who] of PEOPLE.entries()) {
      const email = `sv${i + 1}@demo.test`;
      ids[who] = (await f.user({ email, name: `Bạn ${who}` })).id;
      as[who] = await loginAs(ctx, email);
    }
  });
  afterEach(() => {
    socket?.close();
    socket = undefined;
    jest.restoreAllMocks();
  });

  async function make(body: Record<string, unknown> = {}) {
    const res = await as.leader.post('/api/groups').send({ name: 'Nhóm Thử', visibility: 'PUBLIC', ...body });
    expect(res.status).toBe(201);
    const groupId = res.body.id as string;
    await ctx.prisma.socialGroupMember.createMany({
      data: [
        { groupId, userId: ids.deputy, role: 'DEPUTY', status: 'ACTIVE' },
        { groupId, userId: ids.member, role: 'MEMBER', status: 'ACTIVE' },
      ],
    });
    return groupId;
  }
  const choose = (g: string, who: Who, level: unknown) =>
    as[who].patch(`/api/groups/${g}/notify`).send({ level } as object);
  const chosen = async (g: string, who: Who, level: Level) =>
    expect((await choose(g, who, level).expect(200)).body).toMatchObject({ id: g, myNotify: level });
  const setCategory = (who: Who, category: string, level: string) =>
    as[who].patch(SETTINGS).send({ category, level }).expect(200);
  const post = async (g: string, who: Who, body = 'Bài trong nhóm') => {
    const res = await as[who].post(`/api/groups/${g}/posts`).send({ topic: 'LIFE', body });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const settle = async (g: string, who: Who, postId: string, what: 'approve' | 'reject') => {
    const p = await ctx.prisma.post.findUniqueOrThrow({ where: { id: postId } });
    const seen = { topic: p.editTopic ?? p.topic, body: p.editBody ?? p.body };
    return as[who].post(`/api/groups/${g}/posts/${postId}/${what}`).send(seen).expect(200);
  };
  const comment = (who: Who, postId: string) =>
    as[who].post(`/api/posts/${postId}/comments`).send({ body: 'Hay' }).expect(201);
  const notesOf = async (who: Who, type?: string) =>
    (
      await ctx.prisma.notification.findMany({
        where: { userId: ids[who], type },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
    ).map((n) => ({ ...n, payload: n.payload as { title: string; body: string; url: string; count?: number } }));
  const newPosts = (who: Who) => notesOf(who, 'group.post_new');
  const typesOf = async (who: Who) => (await notesOf(who)).map((n) => n.type).sort();
  const jobsOf = async (who: Who) =>
    (await queue.getJobs(['waiting', 'delayed', 'active'])).filter((j) => j.data.userId === ids[who]);
  const read = (who: Who, id: string) => as[who].post(`/api/notifications/${id}/read`).expect(200);
  const clear = async () => {
    await ctx.prisma.notification.deleteMany();
    await queue.obliterate({ force: true });
  };

  describe('chọn mức', () => {
    it('mặc định là việc liên quan; người ngoài thấy null; đổi thì cả trang nhóm và Cài đặt cùng thấy', async () => {
      const g = await make();
      expect((await as.member.get(`/api/groups/${g}`)).body.myNotify).toBe('RELATED');
      expect((await as.outsider.get(`/api/groups/${g}`)).body.myNotify).toBeNull();
      await chosen(g, 'member', 'ALL');
      expect((await as.member.get(`/api/groups/${g}`)).body.myNotify).toBe('ALL');
      expect((await as.deputy.get(`/api/groups/${g}`)).body.myNotify).toBe('RELATED');
      expect((await as.member.get(SETTINGS)).body.groups).toEqual([
        { id: g, name: 'Nhóm Thử', level: 'ALL', isManager: false },
      ]);
      expect((await as.deputy.get(SETTINGS)).body.groups).toEqual([
        { id: g, name: 'Nhóm Thử', level: 'RELATED', isManager: true },
      ]);
      expect((await as.outsider.get(SETTINGS)).body.groups).toEqual([]);
    });

    it('Cài đặt chỉ liệt kê nhóm đang tham gia và còn hoạt động, xếp theo tên', async () => {
      const [y, a, hidden, asked, invited] = [
        await make({ name: 'Yêu sách' }),
        await make({ name: 'Ánh trăng' }),
        await make({ name: 'Bị ẩn' }),
        await make({ name: 'Đang xin', visibility: 'PRIVATE' }),
        await make({ name: 'Được mời' }),
      ];
      const b = await make({ name: 'Bóng đá' });
      await ctx.prisma.socialGroup.update({ where: { id: hidden }, data: { hiddenAt: new Date() } });
      await ctx.prisma.socialGroupMember.updateMany({
        where: { groupId: asked, userId: ids.member },
        data: { status: 'REQUESTED' },
      });
      await ctx.prisma.socialGroupMember.updateMany({
        where: { groupId: invited, userId: ids.member },
        data: { status: 'INVITED' },
      });
      expect((await as.member.get(SETTINGS)).body.groups.map((x: { id: string }) => x.id)).toEqual([a, b, y]);
    });

    it('người ngoài, đang xin vào, được mời, bị cấm → 403; nhóm Ẩn → 404', async () => {
      const g = await make({ visibility: 'PRIVATE' });
      expect((await choose(g, 'outsider', 'ALL')).status).toBe(403);
      for (const status of ['REQUESTED', 'INVITED', 'BANNED'] as const) {
        await ctx.prisma.socialGroupMember.create({ data: { groupId: g, userId: ids.outsider, status } });
        expect([status, (await choose(g, 'outsider', 'ALL')).status]).toEqual([status, 403]);
        await ctx.prisma.socialGroupMember.deleteMany({ where: { groupId: g, userId: ids.outsider } });
      }
      const secret = await make({ visibility: 'SECRET' });
      expect((await choose(secret, 'outsider', 'ALL')).status).toBe(404);
      expect((await as.member.patch('/api/groups/abc/notify').send({ level: 'ALL' })).status).toBe(404);
      expect((await ctx.http().patch(`/api/groups/${g}/notify`).send({ level: 'ALL' })).status).toBe(401);
    });

    it('mức lạ, thân lạ → 422, không đổi gì', async () => {
      const g = await make();
      for (const wrong of ['', 'all', 'APP', 'PUSH', 'a\u0000b', '__proto__', null, 5, [], ['ALL'], {}])
        expect([wrong, (await choose(g, 'member', wrong)).status]).toEqual([wrong, 422]);
      for (const body of [{}, [], [{ level: 'ALL' }]])
        expect([body, (await as.member.patch(`/api/groups/${g}/notify`).send(body)).status]).toEqual([body, 422]);
      expect((await as.member.patch(`/api/groups/${g}/notify`)).status).toBe(422);
      expect((await as.member.get(`/api/groups/${g}`)).body.myNotify).toBe('RELATED');
    });

    it('rời nhóm hoặc bị cấm rồi vào lại thì về mặc định', async () => {
      const g = await make();
      await chosen(g, 'member', 'OFF');
      await as.member.delete(`/api/groups/${g}/join`).send({ status: 'ACTIVE' }).expect(200);
      expect((await as.member.post(`/api/groups/${g}/join`).expect(200)).body.myNotify).toBe('RELATED');
      await chosen(g, 'member', 'ALL');
      await as.leader.post(`/api/groups/${g}/members/${ids.member}/ban`).expect(200);
      await as.leader.delete(`/api/groups/${g}/members/${ids.member}`).send({ status: 'BANNED' }).expect(200);
      expect((await as.member.post(`/api/groups/${g}/join`).expect(200)).body.myNotify).toBe('RELATED');
    });
  });

  describe('bài mới', () => {
    it('mặc định: bài mới không báo ai, bình luận vẫn báo tác giả như trước', async () => {
      const g = await make();
      const id = await post(g, 'member');
      expect(await ctx.prisma.notification.count()).toBe(0);
      await comment('deputy', id);
      expect(await typesOf('member')).toEqual(['post.commented']);
      expect(await jobsOf('member')).toHaveLength(1);
    });

    it('chọn mọi bài mới: báo một lần, chưa đọc thì cộng dồn và không đẩy thêm, đọc rồi thì báo mới', async () => {
      const g = await make();
      for (const who of ['member', 'deputy'] as const) await chosen(g, who, 'ALL');
      socket = await socketAs(ctx, as.member);
      const seen: NotificationDto[] = [];
      socket.on(SOCKET_EVENTS.serverToClient.notificationNew, (n: NotificationDto) => seen.push(n));
      await new Promise<void>((ok, fail) => socket!.once('connect', ok).once('connect_error', fail));

      const first = await post(g, 'deputy', 'Chào cả nhóm');
      const [one] = await newPosts('member');
      expect(one.payload).toMatchObject({
        title: 'Bạn deputy đăng bài trong Nhóm Thử',
        body: 'Chào cả nhóm',
        url: `/?post=${first}`,
        groupId: g,
      });
      expect(await jobsOf('member')).toHaveLength(1);
      // Người viết không nhận bài của chính mình.
      expect(await newPosts('deputy')).toEqual([]);

      await post(g, 'leader');
      await post(g, 'deputy');
      const [merged, ...more] = await newPosts('member');
      expect(more).toEqual([]);
      expect(merged.id).toBe(one.id);
      expect(merged.payload).toMatchObject({ title: 'Nhóm Thử có 3 bài mới', url: `/groups/${g}`, count: 3 });
      expect(merged.createdAt.getTime()).toBeGreaterThan(one.createdAt.getTime());
      expect(await jobsOf('member')).toHaveLength(1);
      expect((await newPosts('deputy')).map((n) => n.payload.count)).toEqual([1]);

      await read('member', one.id);
      const last = await post(g, 'leader', 'Bài nữa');
      const rows = await newPosts('member');
      expect(rows.map((n) => [n.readAt !== null, n.payload.count])).toEqual([
        [true, 3],
        [false, 1],
      ]);
      expect(rows[1].payload.url).toBe(`/?post=${last}`);
      expect(await jobsOf('member')).toHaveLength(2);

      for (let i = 0; i < 60 && seen.length < 4; i++) await new Promise((r) => setTimeout(r, 25));
      expect(seen.map((n) => [n.id, n.payload.count])).toEqual([
        [one.id, 1],
        [one.id, 2],
        [one.id, 3],
        [rows[1].id, 1],
      ]);
      const list = (await as.member.get('/api/notifications')).body;
      expect([list.unreadCount, list.items[0].id]).toEqual([1, rows[1].id]);
    });

    it('hai nhóm khác nhau thì hai thông báo riêng', async () => {
      const [g1, g2] = [await make({ name: 'Một' }), await make({ name: 'Hai' })];
      for (const g of [g1, g2, g1]) {
        await chosen(g, 'member', 'ALL');
        await post(g, 'leader');
      }
      expect((await newPosts('member')).map((n) => [n.payload.url, n.payload.count]).sort()).toEqual([
        [expect.stringMatching(/^\/\?post=/), 1],
        [`/groups/${g1}`, 2],
      ]);
    });

    it('nhiều bài lên cùng lúc: mỗi người đúng một dòng, đếm đủ, đẩy một lần', async () => {
      const g = await make();
      const extra = await Promise.all(Array.from({ length: 8 }, () => f.user()));
      await ctx.prisma.socialGroupMember.createMany({
        data: extra.map((u) => ({ groupId: g, userId: u.id, notify: 'ALL' as const })),
      });
      await chosen(g, 'member', 'ALL');
      for (let round = 0; round < 25; round++) {
        await clear();
        await Promise.all([post(g, 'leader'), post(g, 'deputy')]);
        const rows = await ctx.prisma.notification.findMany();
        expect([round, rows.length]).toEqual([round, 9]);
        expect(rows.map((n) => (n.payload as { count: number }).count)).toEqual(Array(9).fill(2));
        expect(await jobsOf('member')).toHaveLength(1);
      }
      await clear();
      await Promise.all(Array.from({ length: 10 }, (_, i) => post(g, i % 2 ? 'leader' : 'deputy')));
      expect((await newPosts('member')).map((n) => n.payload.count)).toEqual([10]);
      expect(await jobsOf('member')).toHaveLength(1);
    });

    it('bấm đã đọc xong trước khi cộng dồn: bài mới thành thông báo mới, có đẩy, không chui vào dòng đã đọc', async () => {
      const g = await make();
      await chosen(g, 'member', 'ALL');
      await post(g, 'leader');
      const [one] = await newPosts('member');
      // Hai bài cùng đợi dòng này; người đọc đánh dấu đã đọc rồi mới nhả khóa.
      await whileLocked(ctx.prisma, 'Notification', one.id, [() => post(g, 'leader'), () => post(g, 'deputy')], (tx) =>
        tx.notification.update({ where: { id: one.id }, data: { readAt: new Date() } }),
      );
      const rows = await newPosts('member');
      expect(rows.map((n) => [n.readAt !== null, n.payload.count])).toEqual([
        [true, 1],
        [false, 2],
      ]);
      expect(await jobsOf('member')).toHaveLength(2);
    });

    it('bấm đã đọc cùng lúc có bài mới: không mất bài nào khỏi số đếm, không lỗi', async () => {
      const g = await make();
      await chosen(g, 'member', 'ALL');
      for (let round = 0; round < 25; round++) {
        await clear();
        await post(g, 'leader');
        const [one] = await newPosts('member');
        await Promise.all([post(g, 'deputy'), read('member', one.id)]);
        const rows = (await newPosts('member')).map((n) => [n.readAt !== null, n.payload.count]);
        expect([
          [[true, 2]],
          [
            [true, 1],
            [false, 1],
          ],
        ]).toContainEqual(rows);
        expect(await jobsOf('member')).toHaveLength(rows.length);
      }
    });

    describe('đã đẩy lần nào chưa', () => {
      /** Xử lý mọi job đang chờ như worker làm; trả tiêu đề các lần đã đẩy ra máy. */
      const run = async () => {
        for (const job of await jobsOf('member')) {
          await ctx.app.get(PushProcessor).process(job as never);
          await job.remove();
        }
        return ctx.push.sent.splice(0).map((s) => JSON.parse(s.payload).title);
      };
      let g: string;
      beforeEach(async () => {
        g = await make();
        await chosen(g, 'member', 'ALL');
        await ctx.prisma.pushSubscription.create({
          data: { userId: ids.member, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
        });
      });
      afterEach(() => ctx.clock.set('2026-12-08T03:00:00Z'));

      it('bài đầu rơi vào giờ yên lặng: hết giờ không đẩy bù, bài kế tiếp đẩy đúng một lần rồi im tới khi đọc', async () => {
        await ctx.prisma.user.update({ where: { id: ids.member }, data: { quietFrom: '22:00', quietTo: '06:00' } });
        ctx.clock.set('2026-12-08T16:30:00Z');
        await post(g, 'leader');
        await post(g, 'leader');
        ctx.clock.set('2026-12-08T23:00:00Z');
        expect(await run()).toEqual([]);
        await post(g, 'leader');
        expect(await run()).toEqual(['Nhóm Thử có 3 bài mới']);
        await post(g, 'leader');
        expect(await run()).toEqual([]);
        const [one] = await newPosts('member');
        expect(one.payload.count).toBe(4);
        await read('member', one.id);
        await post(g, 'leader');
        expect(await run()).toEqual(['Bạn leader đăng bài trong Nhóm Thử']);
      });

      it('bài đầu lúc chỉ hiện trong ứng dụng: bật báo ra màn hình rồi thì bài kế tiếp đẩy', async () => {
        await setCategory('member', 'GROUP', 'APP');
        await post(g, 'leader');
        expect(await run()).toEqual([]);
        await setCategory('member', 'GROUP', 'PUSH');
        await post(g, 'leader');
        expect(await run()).toEqual(['Nhóm Thử có 2 bài mới']);
        await post(g, 'leader');
        expect(await run()).toEqual([]);
      });

      it('đẩy hỏng ở mọi máy thì chưa tính là đã đẩy', async () => {
        ctx.push.failWith = 500;
        await post(g, 'leader');
        expect(await run()).toEqual([]);
        ctx.push.failWith = null;
        await post(g, 'leader');
        expect(await run()).toEqual(['Nhóm Thử có 2 bài mới']);
      });

      it('máy hết phiên chỉ nhận lời đăng nhập lại: chưa tính là đã đẩy', async () => {
        const mine = { where: { userId: ids.member } };
        await ctx.prisma.pushSubscription.updateMany({ ...mine, data: { deviceId: 'phien-da-mat' } });
        await post(g, 'leader');
        expect(await run()).toEqual(['UTT Connect']);
        await ctx.prisma.pushSubscription.updateMany({ ...mine, data: { deviceId: null, endedAt: null } });
        await post(g, 'leader');
        expect(await run()).toEqual(['Nhóm Thử có 2 bài mới']);
      });

      it('nhiều bài lên cùng lúc, có worker thật đang chạy: chỉ một lần đẩy', async () => {
        const worker = startWorker(NOTIFICATIONS_QUEUE_NAME, loadEnv(process.env), (job) =>
          ctx.app.get(PushProcessor).process(job as never),
        );
        try {
          for (let round = 0; round < 15; round++) {
            await ctx.prisma.notification.deleteMany();
            // Dòng chưa từng được đẩy, rồi nhiều bài cùng cộng dồn vào.
            await setCategory('member', 'GROUP', 'APP');
            await post(g, 'leader');
            await setCategory('member', 'GROUP', 'PUSH');
            await Promise.all([post(g, 'leader'), post(g, 'deputy'), post(g, 'leader'), post(g, 'deputy')]);
            for (let i = 0; i < 100 && (ctx.push.sent.length === 0 || (await jobsOf('member')).length > 0); i++)
              await new Promise((r) => setTimeout(r, 20));
            expect([round, ctx.push.sent.splice(0).length]).toEqual([round, 1]);
          }
        } finally {
          await worker.close();
        }
      });
    });

    it('nhóm phải duyệt: duyệt rồi mới báo và báo một lần; từ chối, bản sửa thì không báo', async () => {
      const g = await make({ approvePosts: true });
      await chosen(g, 'deputy', 'ALL');
      await chosen(g, 'member', 'ALL');
      const id = await post(g, 'member', 'Chờ nhé');
      expect(await newPosts('deputy')).toEqual([]);
      await settle(g, 'leader', id, 'approve');
      expect((await newPosts('deputy')).map((n) => n.payload)).toEqual([
        expect.objectContaining({ title: 'Bạn member đăng bài trong Nhóm Thử', body: 'Chờ nhé', url: `/?post=${id}` }),
      ]);
      expect(await typesOf('member')).toEqual(['group.post_approved']);

      await as.member.patch(`/api/posts/${id}`).send({ topic: 'LIFE', body: 'Sửa lại' }).expect(200);
      await settle(g, 'leader', id, 'approve');
      await settle(g, 'leader', await post(g, 'member', 'Không ổn'), 'reject');
      await as.member.patch(`/api/posts/${id}`).send({ topic: 'LIFE', body: 'Sửa hỏng' }).expect(200);
      await settle(g, 'leader', id, 'reject');
      // Tác giả đọc được đúng bản nào không được duyệt, không phải bài đang đăng.
      expect((await notesOf('member', 'group.post_rejected')).map((n) => n.payload.body)).toEqual([
        'Không ổn',
        'Sửa hỏng',
      ]);
      expect((await newPosts('deputy')).map((n) => n.payload.count)).toEqual([1]);
    });

    it('người đã rời, bị cấm, đang xin vào không nhận bài mới', async () => {
      const g = await make();
      await chosen(g, 'member', 'ALL');
      await chosen(g, 'deputy', 'ALL');
      await as.member.delete(`/api/groups/${g}/join`).send({ status: 'ACTIVE' }).expect(200);
      await as.leader.post(`/api/groups/${g}/members/${ids.deputy}/ban`).expect(200);
      await ctx.prisma.socialGroupMember.create({
        data: { groupId: g, userId: ids.outsider, status: 'REQUESTED', notify: 'ALL' },
      });
      await post(g, 'leader');
      expect(await ctx.prisma.notification.count({ where: { type: 'group.post_new' } })).toBe(0);
    });

    it('nhóm đông tốn số truy vấn như nhóm vắng', async () => {
      const cost = async (people: number) => {
        const g = await make();
        const users = await Promise.all(Array.from({ length: people }, () => f.user()));
        await ctx.prisma.socialGroupMember.createMany({
          data: users.map((u) => ({ groupId: g, userId: u.id, notify: 'ALL' as const })),
        });
        const query = jest.spyOn(Client.prototype, 'query');
        await post(g, 'leader');
        const count = query.mock.calls.length;
        query.mockRestore();
        expect(await ctx.prisma.notification.count({ where: { userId: { in: users.map((u) => u.id) } } })).toBe(people);
        return count;
      };
      expect(await cost(60)).toBe(await cost(1));
    });
  });

  describe('mức của nhóm gặp mức của loại', () => {
    it('tắt nhóm: không nhận bình luận, cảm xúc, việc cần duyệt của nhóm đó; ngoài nhóm vẫn nhận', async () => {
      const g = await make({ approvePosts: true });
      await chosen(g, 'deputy', 'OFF');
      const inside = await post(g, 'deputy');
      await comment('leader', inside);
      await as.leader.post(`/api/posts/${inside}/react`).send({ kind: 'LIKE' }).expect(200);
      await post(g, 'member');
      expect(await typesOf('deputy')).toEqual([]);
      expect(await typesOf('leader')).toEqual(['group.post_pending']);

      const outside = (await as.deputy.post('/api/posts').send({ topic: 'LIFE', body: 'Ngoài nhóm' }).expect(201)).body
        .id;
      await comment('leader', outside);
      await as.leader.post(`/api/posts/${outside}/react`).send({ kind: 'LIKE' }).expect(200);
      expect(await typesOf('deputy')).toEqual(['post.commented', 'post.reacted']);
    });

    it('tắt nhóm vẫn nhận việc đổi vai trò của mình, có đẩy', async () => {
      const g = await make();
      await chosen(g, 'member', 'OFF');
      await setCategory('member', 'GROUP', 'OFF');
      await as.leader.patch(`/api/groups/${g}/members/${ids.member}`).send({ role: 'DEPUTY' }).expect(200);
      expect(await typesOf('member')).toEqual(['group.role']);
      expect(await jobsOf('member')).toHaveLength(1);
    });

    it('lấy mức im lặng hơn, theo cả hai chiều', async () => {
      const g = await make();
      await chosen(g, 'member', 'ALL');
      await setCategory('member', 'GROUP', 'APP');
      await post(g, 'leader');
      expect(await typesOf('member')).toEqual(['group.post_new']);
      expect(await jobsOf('member')).toEqual([]);

      await clear();
      await setCategory('member', 'GROUP', 'OFF');
      await post(g, 'leader');
      expect(await typesOf('member')).toEqual([]);

      await chosen(g, 'member', 'RELATED');
      await setCategory('member', 'COMMENT', 'OFF');
      await comment('leader', await post(g, 'member'));
      expect(await typesOf('member')).toEqual([]);
    });

    it('nơi gửi quên nói nhóm nào thì vẫn gửi', async () => {
      const g = await make();
      await chosen(g, 'member', 'OFF');
      await ctx.app
        .get(NotificationsService)
        .notify([ids.member], 'group.approved', { title: 'a', body: 'b', url: '/' });
      expect(await typesOf('member')).toEqual(['group.approved']);
    });
  });

  describe('đã chờ đẩy rồi mới đổi', () => {
    const run = async (who: Who) => {
      for (const job of await jobsOf(who)) await ctx.app.get(PushProcessor).process(job as never);
      return ctx.push.sent.splice(0).length;
    };
    beforeEach(() =>
      ctx.prisma.pushSubscription.create({
        data: { userId: ids.member, endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
      }),
    );

    it('bài mới: chỉ còn chọn mọi bài mới và còn trong nhóm mới đẩy', async () => {
      const g = await make();
      await chosen(g, 'member', 'ALL');
      await post(g, 'leader');
      for (const level of ['RELATED', 'OFF'] as const) {
        await chosen(g, 'member', level);
        expect([level, await run('member')]).toEqual([level, 0]);
      }
      await chosen(g, 'member', 'ALL');
      expect(await run('member')).toBe(1);
      await as.member.delete(`/api/groups/${g}/join`).send({ status: 'ACTIVE' }).expect(200);
      expect(await run('member')).toBe(0);
    });

    it('bình luận trong nhóm: tắt nhóm thì thôi đẩy, việc đổi vai trò thì vẫn đẩy', async () => {
      const g = await make();
      await comment('leader', await post(g, 'member'));
      expect(await run('member')).toBe(1);
      await chosen(g, 'member', 'OFF');
      expect(await run('member')).toBe(0);
      await as.leader.patch(`/api/groups/${g}/members/${ids.member}`).send({ role: 'DEPUTY' }).expect(200);
      expect(await run('member')).toBe(1);
    });
  });

  it('gửi thông báo hỏng thì đăng, gửi duyệt, sửa, duyệt và từ chối bài vẫn xong', async () => {
    const g = await make();
    const strict = await make({ approvePosts: true });
    await chosen(g, 'member', 'ALL');
    jest.spyOn(ctx.app.get(NotificationsService), 'notify').mockRejectedValue(new Error('hỏng'));
    await post(g, 'leader');
    const id = await post(strict, 'member');
    await settle(strict, 'leader', id, 'approve');
    await as.member.patch(`/api/posts/${id}`).send({ topic: 'LIFE', body: 'Sửa lại' }).expect(200);
    await settle(strict, 'leader', id, 'approve');
    await settle(strict, 'leader', await post(strict, 'member'), 'reject');
    expect((await ctx.prisma.post.findUniqueOrThrow({ where: { id } })).body).toBe('Sửa lại');
  });
});
