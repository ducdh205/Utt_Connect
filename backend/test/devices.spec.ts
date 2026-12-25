import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { DeviceDto } from '@utt/shared';
import { createHash } from 'node:crypto';
import type { Socket } from 'socket.io-client';
import type { Response } from 'supertest';
import { RedisService } from '../src/config/redis.service';
import { ChatAccessService } from '../src/services/chat/chat-access.service';
import { SessionService } from '../src/services/auth/session.service';
import { PushService } from '../src/services/notifications/push.service';
import { deviceName } from '../src/utils/device-name';
import { makeFactories } from './factories';
import { signToken } from './fixtures/keys';
import { bootApp, loginAs, resetDb, sidOf, socketAs, whileLocked, type Ctx } from './helpers';

const DAY = 86_400;
const UA = {
  chromeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  edgeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  cocWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) coc_coc_browser/131.0.202 Chrome/125.0.0.0 Safari/537.36',
  safariPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  chromePhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1',
  edgePhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/143.0.3650.80 Mobile/15E148 Safari/605.1.15',
  firefoxPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15',
  samsung:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  safariPad:
    'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
};
const UNKNOWN = 'Máy chưa rõ tên';

describe('deviceName', () => {
  it.each([
    ['chromeWin', 'Chrome trên Windows'],
    ['edgeWin', 'Edge trên Windows'],
    ['cocWin', 'Cốc Cốc trên Windows'],
    ['safariPhone', 'Safari trên iPhone'],
    ['chromePhone', 'Chrome trên iPhone'],
    ['edgePhone', 'Edge trên iPhone'],
    ['firefoxPhone', 'Firefox trên iPhone'],
    ['samsung', 'Samsung Internet trên Android'],
    ['chromeAndroid', 'Chrome trên Android'],
    ['firefoxLinux', 'Firefox trên Linux'],
    ['safariMac', 'Safari trên macOS'],
    ['safariPad', 'Safari trên iPad'],
  ] as const)('%s → %s', (key, name) => expect(deviceName(UA[key])).toBe(name));

  it.each([undefined, '', 'curl/8.5.0', 'x'.repeat(10_000), 'Chrome/'.repeat(1500), 'Windows '.repeat(1300)])(
    'không nhận ra thì chưa rõ tên',
    (ua) => expect(deviceName(ua)).toBe(UNKNOWN),
  );
});

describe('thiết bị đăng nhập và phiên', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let an: { id: string };
  const sockets: Socket[] = [];

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await redis().flushdb();
    ctx.clock.set('2026-12-08T03:00:00Z');
    ctx.push.sent = [];
    ctx.push.failWith = null;
    an = await f.user({ email: 'sv1@demo.test', name: 'Minh An' });
    await f.user({ email: 'sv2@demo.test', name: 'Thanh Bình' });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    for (const s of sockets.splice(0)) s.disconnect();
  });

  const redis = () => ctx.app.get(RedisService).client;
  const sessions = () => ctx.app.get(SessionService);
  type Agent = Awaited<ReturnType<typeof loginAs>>;
  const login = (email = 'sv1@demo.test', ua = UA.chromeWin, over?: Agent) => loginAs(ctx, email, { ua, over });
  const cookieOf = (res: Response) =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).find((c) => c.startsWith('sid='));
  const me = (sid: string, ua = UA.chromeWin) =>
    ctx.http().get('/api/me').set('Cookie', `sid=${sid}`).set('User-Agent', ua);
  const devices = async (agent: Agent): Promise<DeviceDto[]> =>
    (await agent.get('/api/me/devices').expect(200)).body.items;
  /** Phiên như bản trước để lại: chỉ có `sess:` và `usess:`. */
  const oldSession = async (userId = an.id, ttl = 20 * DAY, sid = `cu-${Math.random().toString(36).slice(2)}`) => {
    await redis().set(`sess:${sid}`, userId, 'EX', ttl);
    await redis().sadd(`usess:${userId}`, sid);
    await redis().expire(`usess:${userId}`, ttl);
    return sid;
  };
  /** Lần dùng gần nhất đã 11 phút, nên yêu cầu kế tiếp sẽ gia hạn. */
  const makeStale = async (sid: string) => {
    await redis().hset(`sessmeta:${sid}`, 'lastSeenAt', Date.now() - 11 * 60_000);
    for (const key of ['sess', 'sessmeta']) await redis().expire(`${key}:${sid}`, 100);
  };
  const keysOf = (sid: string) => redis().exists(`sess:${sid}`, `sessmeta:${sid}`);

  describe('danh sách', () => {
    it('hai máy: đúng tên, máy này đứng đầu; không lộ mã phiên', async () => {
      const laptop = await login();
      const phone = await login('sv1@demo.test', UA.safariPhone);
      await login('sv2@demo.test');
      const res = await laptop.get('/api/me/devices').expect(200);
      const items = res.body.items as DeviceDto[];
      expect(items.map((d) => [d.name, d.current])).toEqual([
        ['Chrome trên Windows', true],
        ['Safari trên iPhone', false],
      ]);
      for (const d of items) {
        expect(Object.keys(d).sort()).toEqual(['createdAt', 'current', 'id', 'lastSeenAt', 'name']);
        for (const at of [d.createdAt, d.lastSeenAt])
          expect(Math.abs(Date.parse(at!) - Date.now())).toBeLessThan(10_000);
      }
      const hash = (sid: string) => createHash('sha256').update(sid).digest('base64url').slice(0, 22);
      expect(items.map((d) => d.id)).toEqual([hash(sidOf(laptop)), hash(sidOf(phone))]);
      expect((await devices(phone)).map((d) => d.name)).toEqual(['Safari trên iPhone', 'Chrome trên Windows']);
    });

    it('sau máy này là máy mới dùng nhất; phiên đã hết hạn thì không hiện và được dọn; không quét cả kho Redis', async () => {
      const here = await login();
      const [a, b, gone] = await Promise.all([1, 2, 3].map(() => login('sv1@demo.test', UA.samsung)));
      await redis().hset(`sessmeta:${sidOf(a)}`, 'lastSeenAt', Date.now() - 3 * DAY * 1000);
      await redis().hset(`sessmeta:${sidOf(b)}`, 'lastSeenAt', Date.now() - DAY * 1000);
      await redis().del(`sess:${sidOf(gone)}`);
      const old = await oldSession();
      const spies = [jest.spyOn(redis(), 'keys'), jest.spyOn(redis(), 'scan')];
      const id = (sid: string) => createHash('sha256').update(sid).digest('base64url').slice(0, 22);
      expect((await devices(here)).map((d) => d.id)).toEqual([sidOf(here), sidOf(b), sidOf(a), old].map(id));
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      expect(await redis().sismember(`usess:${an.id}`, sidOf(gone))).toBe(0);
      expect(await redis().scard(`usess:${an.id}`)).toBe(4);
    });

    it('chưa đăng nhập → 401', async () => {
      expect((await ctx.http().get('/api/me/devices')).status).toBe(401);
      expect((await ctx.http().delete('/api/me/devices/x')).status).toBe(401);
      expect((await ctx.http().post('/api/me/devices/logout-others')).status).toBe(401);
    });
  });

  describe('phiên từ trước khi cập nhật', () => {
    it('vẫn dùng được, hiện trong danh sách; dùng một lần thì có tên máy, ngày đăng nhập vẫn chưa rõ', async () => {
      const old = await oldSession();
      const here = await login();
      const listed = async () => (await devices(here)).find((d) => !d.current);
      expect(await listed()).toEqual({
        id: expect.any(String),
        name: UNKNOWN,
        createdAt: null,
        lastSeenAt: null,
        current: false,
      });
      const res = await me(old, UA.safariPhone).expect(200);
      expect(cookieOf(res)).toContain(`sid=${old};`);
      expect(await redis().ttl(`sess:${old}`)).toBeGreaterThan(30 * DAY - 10);
      expect(await listed()).toMatchObject({
        name: 'Safari trên iPhone',
        createdAt: null,
        lastSeenAt: expect.any(String),
      });
    });

    it('mở danh sách ngay từ phiên cũ: máy này đã có tên', async () => {
      const old = await oldSession();
      const res = await ctx.http().get('/api/me/devices').set('Cookie', `sid=${old}`).set('User-Agent', UA.edgeWin);
      expect(res.body.items).toEqual([
        {
          id: expect.any(String),
          name: 'Edge trên Windows',
          createdAt: null,
          lastSeenAt: expect.any(String),
          current: true,
        },
      ]);
    });

    it('đăng xuất được từ máy khác, và tự đăng xuất được', async () => {
      const [a, b] = [await oldSession(), await oldSession()];
      const here = await login();
      const [first] = (await devices(here)).filter((d) => !d.current);
      await here.delete(`/api/me/devices/${first.id}`).expect(200);
      const codes = [(await me(a)).status, (await me(b)).status];
      expect(codes.sort()).toEqual([200, 401]);
      const left = codes[0] === 200 && (await keysOf(a)) ? a : b;
      const out = await ctx.http().post('/api/auth/logout').set('Cookie', `sid=${left}`);
      expect(out.status).toBe(200);
      expect([(await me(a)).status, (await me(b)).status]).toEqual([401, 401]);
    });
  });

  describe('đăng xuất từng máy', () => {
    const open = async (agent: Agent) => {
      const s = await socketAs(ctx, agent);
      sockets.push(s);
      if (!s.connected) await new Promise<void>((ok, no) => s.once('connect', () => ok()).once('connect_error', no));
      return s;
    };

    it('máy kia mất quyền và socket ngắt ngay; máy này, máy thứ ba và người khác không sao', async () => {
      const [here, lost, third] = [
        await login(),
        await login('sv1@demo.test', UA.samsung),
        await login('sv1@demo.test', UA.edgeWin),
      ];
      const other = await login('sv2@demo.test');
      const [sHere, sLost, sThird, sOther] = [await open(here), await open(lost), await open(third), await open(other)];
      const target = (await devices(here)).find((d) => d.name.startsWith('Samsung'))!;
      const cut = new Promise((ok) => sLost.once('disconnect', ok));
      expect((await here.delete(`/api/me/devices/${target.id}`)).status).toBe(200);
      expect((await lost.get('/api/me')).status).toBe(401);
      await cut;
      await new Promise((r) => setTimeout(r, 100));
      expect([sHere, sLost, sThird, sOther].map((s) => s.connected)).toEqual([true, false, true, true]);
      for (const agent of [here, third, other]) await agent.get('/api/me').expect(200);
      expect(await devices(here)).toHaveLength(2);
      expect((await here.delete(`/api/me/devices/${target.id}`)).status).toBe(404);
    });

    it('phiên bị hủy đúng lúc socket đang bắt tay: không nối được', async () => {
      const agent = await login();
      jest.spyOn(ctx.app.get(ChatAccessService), 'listActiveConversationIds').mockImplementationOnce(async () => {
        await sessions().destroy(sidOf(agent));
        return [];
      });
      await expect(open(agent)).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
    });

    it('đăng xuất mọi máy khác', async () => {
      const [here, a, b] = [await login(), await login(), await login('sv1@demo.test', UA.samsung)];
      const other = await login('sv2@demo.test');
      await here.post('/api/me/devices/logout-others').expect(200);
      expect(await Promise.all([here, a, b, other].map(async (x) => (await x.get('/api/me')).status))).toEqual([
        200, 401, 401, 200,
      ]);
      expect((await devices(here)).map((d) => d.current)).toEqual([true]);
    });

    it('máy của người khác, mã lạ → 404; máy này → 409', async () => {
      const [here, other] = [await login(), await login('sv2@demo.test')];
      const [theirs] = await devices(other);
      for (const id of [theirs.id, 'khong-co', '%00', sidOf(other), sidOf(here), '..%2f..'])
        expect([id, (await here.delete(`/api/me/devices/${id}`)).status]).toEqual([id, 404]);
      await other.get('/api/me').expect(200);
      const [mine] = await devices(here);
      const res = await here.delete(`/api/me/devices/${mine.id}`);
      expect([res.status, res.body.message]).toEqual([409, 'Hãy dùng nút Đăng xuất.']);
      await here.get('/api/me').expect(200);
    });
  });

  describe('tự gia hạn', () => {
    it('quá 10 phút từ lần dùng trước: đủ 30 ngày lại từ đầu, cookie giống hệt lúc đăng nhập; gọi lại ngay thì thôi', async () => {
      for (const origin of ['http://localhost:8080', 'https://uttconnect.example']) {
        const app = await bootApp({ APP_ORIGIN: origin });
        try {
          const login = await app
            .http()
            .post('/api/auth/demo')
            .send({ email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE });
          const first = cookieOf(login)!;
          const sid = decodeURIComponent(first.split(';')[0].slice(4));
          const get = () => app.http().get('/api/me').set('Cookie', `sid=${sid}`);
          expect(cookieOf(await get())).toBeUndefined();
          await makeStale(sid);
          await redis().expire(`usess:${an.id}`, 100);
          const again = cookieOf(await get())!;
          const flags = (c: string) => c.replace(/Expires=[^;]+/, '');
          expect(flags(again)).toBe(flags(first));
          expect(/; Secure/.test(again)).toBe(origin.startsWith('https'));
          for (const key of [`sess:${sid}`, `sessmeta:${sid}`, `usess:${an.id}`])
            expect(await redis().ttl(key)).toBeGreaterThan(30 * DAY - 10);
          expect(cookieOf(await get())).toBeUndefined();
        } finally {
          await app.close();
        }
      }
    });

    it('20 yêu cầu cùng lúc: chỉ một lần gia hạn', async () => {
      const sid = sidOf(await login());
      await makeStale(sid);
      const all = await Promise.all(Array.from({ length: 20 }, () => me(sid)));
      expect(all.map((r) => r.status)).toEqual(Array(20).fill(200));
      expect(all.filter((r) => cookieOf(r))).toHaveLength(1);
    });

    it('touch chạy sau destroy không tạo lại khóa nào', async () => {
      const sid = sidOf(await login());
      const user = (await sessions().get(sid))!;
      await makeStale(sid);
      await sessions().destroy(sid);
      expect(await sessions().touch(user, UA.chromeWin)).toBe(false);
      expect(await keysOf(sid)).toBe(0);
      expect(await redis().exists(`usess:${an.id}`)).toBe(0);
    });

    it('chạy đua với đăng xuất, 40 vòng: phiên không sống lại', async () => {
      const here = await login();
      for (let round = 0; round < 40; round++) {
        const sid = await sessions().create(an.id, UA.samsung);
        await makeStale(sid);
        const calls = Array.from({ length: 20 }, () => me(sid));
        const all = calls.map((c) => c.then((r) => r.status));
        await new Promise((r) => setTimeout(r, round % 10));
        if (round % 2) await ctx.http().post('/api/auth/logout').set('Cookie', `sid=${sid}`);
        else await here.post('/api/me/devices/logout-others').expect(200);
        for (const status of await Promise.all(all)) expect([200, 401]).toContain(status);
        expect([round, (await me(sid)).status, await keysOf(sid)]).toEqual([round, 401, 0]);
        expect(await redis().sismember(`usess:${an.id}`, sid)).toBe(0);
      }
    }, 60_000);

    it('phiên bị hủy khi yêu cầu còn đang chạy: phản hồi không đặt lại cookie', async () => {
      const agent = await login();
      const sid = sidOf(agent);
      const n = await ctx.prisma.notification.create({
        data: { userId: an.id, type: 'demo.ping', payload: { title: 'a', body: 'b', url: '/' } },
      });
      await makeStale(sid);
      const read = () =>
        ctx
          .http()
          .post(`/api/notifications/${n.id}/read`)
          .set('Cookie', `sid=${sid}`)
          .then((r) => r);
      const [res] = await whileLocked(ctx.prisma, 'Notification', n.id, [read], () => sessions().destroy(sid));
      expect([res.status, cookieOf(res)]).toEqual([200, undefined]);
      expect(await keysOf(sid)).toBe(0);
    });

    it('Redis lỗi đúng lúc gia hạn: yêu cầu vẫn 200, không có cookie', async () => {
      const sid = sidOf(await login());
      await makeStale(sid);
      jest.spyOn(redis(), 'eval').mockRejectedValue(new Error('Redis hỏng'));
      const res = await me(sid);
      expect([res.status, cookieOf(res)]).toEqual([200, undefined]);
    });

    it('bị chặn ở bước kiểm quyền thì không gia hạn: chờ duyệt, thiếu quyền, bị khóa', async () => {
      const sid = sidOf(await login());
      const get = (path: string) => ctx.http().get(path).set('Cookie', `sid=${sid}`);
      const untouched = async () => {
        expect(await redis().ttl(`sess:${sid}`)).toBeLessThanOrEqual(100);
      };
      await makeStale(sid);
      const denied = await get('/api/admin/ping');
      expect([denied.status, cookieOf(denied)]).toEqual([403, undefined]);
      await untouched();

      await ctx.prisma.user.update({ where: { id: an.id }, data: { status: 'PENDING' } });
      const pending = await get('/api/me/devices');
      expect([pending.status, cookieOf(pending)]).toEqual([403, undefined]);
      await untouched();

      await ctx.prisma.user.update({ where: { id: an.id }, data: { status: 'LOCKED' } });
      const locked = await get('/api/me');
      expect([locked.status, cookieOf(locked)]).toEqual([401, undefined]);
      expect(await keysOf(sid)).toBe(0);
    });
  });

  describe('đăng nhập khi trình duyệt còn phiên cũ', () => {
    it('thành công thì phiên cũ mất, sai mã thì phiên cũ còn nguyên', async () => {
      const agent = await login();
      const old = sidOf(agent);
      const wrong = await agent.post('/api/auth/demo').send({ email: 'sv2@demo.test', passcode: 'sai' });
      expect([wrong.status, (await me(old)).status]).toEqual([401, 200]);
      await login('sv2@demo.test', UA.chromeWin, agent);
      expect(sidOf(agent)).not.toBe(old);
      expect([(await me(old)).status, (await agent.get('/api/me')).body.email]).toEqual([401, 'sv2@demo.test']);
    });

    it('tài khoản bị khóa đăng nhập đè: bị từ chối, phiên cũ còn nguyên', async () => {
      const agent = await login();
      await ctx.prisma.user.update({ where: { email: 'sv2@demo.test' }, data: { status: 'LOCKED' } });
      const res = await agent
        .post('/api/auth/demo')
        .send({ email: 'sv2@demo.test', passcode: process.env.DEMO_PASSCODE });
      expect(res.status).toBe(403);
      expect((await agent.get('/api/me')).body.email).toBe('sv1@demo.test');
    });

    it.each(['microsoft', 'google'] as const)('qua %s cũng vậy: ghi tên máy, hủy phiên cũ; hỏng thì giữ', async (p) => {
      const agent = await login();
      const old = sidOf(agent);
      const callback = async (token: (nonce: string) => Promise<string | undefined>) => {
        const start = await agent.get(`/api/auth/${p}/start`);
        const url = new URL(start.headers.location);
        const id_token = await token(url.searchParams.get('nonce')!);
        jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new globalThis.Response(JSON.stringify({ id_token })));
        return agent
          .get(`/api/auth/${p}/callback`)
          .query({ code: 'c', state: url.searchParams.get('state') })
          .set('User-Agent', UA.edgeWin);
      };
      const bad = await callback(async () => undefined);
      expect([bad.headers.location, cookieOf(bad)]).toEqual(['/login?error=failed', undefined]);
      expect((await me(old)).status).toBe(200);

      const ok = await callback((nonce) => signToken(p, { nonce }));
      expect(ok.headers.location).toBe('/pending');
      expect((await me(old)).status).toBe(401);
      const sid = sidOf(agent);
      expect(await redis().hget(`sessmeta:${sid}`, 'device')).toBe('Edge trên Windows');
    });
  });

  it('không có mã phiên trong phản hồi hay nhật ký, kể cả khi có lỗi', async () => {
    const logged: unknown[] = [];
    for (const level of ['error', 'warn', 'log', 'debug', 'verbose'] as const)
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => void logged.push(args));
    const agents = [await login(), await login('sv1@demo.test', UA.samsung), await login('sv1@demo.test', UA.edgeWin)];
    const sids = [...agents.map(sidOf), await oldSession()];
    const [here] = agents;
    const bodies: string[] = [];
    const call = async (method: 'get' | 'post' | 'delete', path: string, body?: object) => {
      const res = await here[method](path).send(body);
      bodies.push(res.text);
      return res;
    };
    const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
    await call('get', '/api/me');
    const [, target] = (await call('get', '/api/me/devices')).body.items as DeviceDto[];
    await call('post', '/api/push/subscribe', { endpoint, keys: { p256dh: 'p', auth: 'a' } });
    await call('post', '/api/push/resume', { endpoint });
    const [row] = await ctx.prisma.pushSubscription.findMany();
    expect(row.deviceId).toMatch(/^[\w-]{22}$/);
    await makeStale(sids[0]);
    jest.spyOn(redis(), 'eval').mockRejectedValueOnce(new Error('Redis hỏng'));
    await call('get', '/api/me');
    jest.spyOn(redis(), 'smembers').mockRejectedValueOnce(new Error('Redis hỏng'));
    expect((await call('get', '/api/me/devices')).status).toBe(500);
    await redis().set(`sessmeta:${sids[1]}`, 'sai kiểu');
    expect((await call('get', '/api/me/devices')).status).toBe(500);
    await redis().del(`sessmeta:${sids[1]}`);
    await call('delete', `/api/me/devices/${target.id}`);
    await call('delete', `/api/me/devices/${sids[2]}`);
    await call('post', '/api/me/devices/logout-others');
    await call('post', '/api/auth/logout');
    const all = JSON.stringify([bodies, logged, await ctx.prisma.pushSubscription.findMany(), row]);
    expect(logged.length).toBeGreaterThan(0);
    for (const sid of sids) expect(all).not.toContain(sid);
  });

  describe('thông báo đẩy theo phiên', () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/may-1';
    const keys = { p256dh: 'p', auth: 'a' };
    const LAST = { title: 'UTT Connect', body: 'Mở UTT Connect để tiếp tục nhận thông báo.', url: '/login' };
    const turnOn = (agent: Agent, at = endpoint) =>
      agent.post('/api/push/subscribe').send({ endpoint: at, keys }).expect(200);
    const resume = async (agent: Agent) => (await agent.post('/api/push/resume').send({ endpoint }).expect(200)).body;
    const rows = () => ctx.prisma.pushSubscription.findMany({ orderBy: { endpoint: 'asc' } });
    /** Đẩy một thông báo tới An; trả số máy nhận được (theo dịch vụ) và những gì đã gửi ra. */
    const push = async () => {
      const sent = await ctx.app.get(PushService).send(an.id, { title: 'Nội dung', body: 'riêng', url: '/x' });
      return [sent, ctx.push.sent.splice(0).map((s) => JSON.parse(s.payload))];
    };
    const CONTENT = { title: 'Nội dung', body: 'riêng', url: '/x' };

    it('đăng xuất ở chính máy đó, hoặc từ máy khác: đăng ký bị xóa ngay, máy còn lại vẫn nhận', async () => {
      const [here, lost] = [await login(), await login('sv1@demo.test', UA.samsung)];
      await turnOn(here);
      await turnOn(lost, `${endpoint}-2`);
      const target = (await devices(here)).find((d) => !d.current)!;
      await here.delete(`/api/me/devices/${target.id}`).expect(200);
      expect((await rows()).map((r) => r.endpoint)).toEqual([endpoint]);
      expect(await push()).toEqual([1, [CONTENT]]);
      await here.post('/api/auth/logout').expect(200);
      expect(await rows()).toEqual([]);
    });

    it('đăng xuất chỉ báo xong khi mọi nơi nghe sự kiện đã làm xong', async () => {
      const agent = await login();
      let done = false;
      const slow = () => new Promise<void>((ok) => setTimeout(() => ok(void (done = true)), 150));
      ctx.app.get(EventEmitter2).once('auth.logout', slow, { promisify: true });
      await agent.post('/api/auth/logout').expect(200);
      expect(done).toBe(true);
    });

    it('bị đăng xuất từ máy khác rồi đăng nhập lại: phải tự bật lại', async () => {
      const [here, lost] = [await login(), await login('sv1@demo.test', UA.samsung)];
      await turnOn(lost);
      await here.post('/api/me/devices/logout-others').expect(200);
      expect(await resume(await login())).toEqual({ on: false });
      expect(await push()).toEqual([0, []]);
    });

    it('người khác đăng nhập đè cùng trình duyệt: không nhận tin của người trước', async () => {
      const browser = await login();
      await turnOn(browser);
      await login('sv2@demo.test', UA.chromeWin, browser);
      expect(await resume(browser)).toEqual({ on: false });
      expect(await push()).toEqual([0, []]);
    });

    it('máy của An nay do Bình dùng, phiên An còn sống: máy đó thôi nhận tin của An; An quay lại thì nhận tiếp', async () => {
      await turnOn(await login());
      await turnOn(await login('sv1@demo.test', UA.samsung), `${endpoint}-2`);
      const binh = await login('sv2@demo.test');
      expect(await resume(binh)).toEqual({ on: false });
      expect(await push()).toEqual([1, [CONTENT]]);
      expect(await resume(binh)).toEqual({ on: false });
      expect(await resume(await login())).toEqual({ on: true });
      expect(await push()).toEqual([2, [CONTENT, CONTENT]]);
    });

    it('resume với địa chỉ hỏng: 422', async () => {
      const agent = await login();
      for (const body of [undefined, {}, { endpoint: 5 }, { endpoint: '' }, { endpoint: { contains: 'x' } }, []])
        expect((await agent.post('/api/push/resume').send(body)).status).toBe(422);
    });

    it('chính người đó đăng nhập đè: nối lại rồi nhận tiếp', async () => {
      const browser = await login();
      await turnOn(browser);
      await login('sv1@demo.test', UA.chromeWin, browser);
      expect(await push()).toEqual([0, []]);
      expect(await resume(browser)).toEqual({ on: true });
      expect(await push()).toEqual([1, [CONTENT]]);
    });

    it('phiên hết hạn: đúng một lời đăng nhập lại, không tính là đã gửi; đăng nhập lại thì nhận tiếp', async () => {
      const agent = await login();
      await turnOn(agent);
      await redis().del(`sess:${sidOf(agent)}`);
      expect(await push()).toEqual([0, [LAST]]);
      expect(await push()).toEqual([0, []]);
      const again = await login();
      expect(await resume(again)).toEqual({ on: true });
      expect(await push()).toEqual([1, [CONTENT]]);
    });

    it('nhiều job chạy cùng lúc: vẫn một lời', async () => {
      for (let round = 0; round < 10; round++) {
        const agent = await login();
        await turnOn(agent);
        await redis().del(`sess:${sidOf(agent)}`);
        await Promise.all(Array.from({ length: 8 }, () => ctx.app.get(PushService).send(an.id, CONTENT)));
        expect([round, ctx.push.sent.splice(0).map((s) => JSON.parse(s.payload))]).toEqual([round, [LAST]]);
      }
    });

    it('đang giờ yên lặng: chưa gửi lời đó, hết giờ mới gửi', async () => {
      const agent = await login();
      await turnOn(agent);
      await redis().del(`sess:${sidOf(agent)}`);
      await ctx.prisma.user.update({ where: { id: an.id }, data: { quietFrom: '22:00', quietTo: '06:00' } });
      ctx.clock.set('2026-12-08T16:30:00Z');
      expect(await push()).toEqual([0, []]);
      ctx.clock.set('2026-12-08T23:00:00Z');
      expect(await push()).toEqual([0, [LAST]]);
    });

    it('Redis lỗi thì không coi là hết hạn: báo lỗi để hàng đợi thử lại', async () => {
      await turnOn(await login());
      jest.spyOn(redis(), 'smembers').mockRejectedValueOnce(new Error('Redis hỏng'));
      await expect(push()).rejects.toThrow('Redis hỏng');
      expect(ctx.push.sent).toEqual([]);
      expect(await push()).toEqual([1, [CONTENT]]);
    });

    describe('đăng ký từ trước khi cập nhật', () => {
      const oldRow = (days: number) =>
        ctx.prisma.pushSubscription.create({
          data: {
            userId: an.id,
            endpoint,
            p256dh: 'p',
            auth: 'a',
            legacyUntil: new Date(Date.now() + days * DAY * 1000),
          },
        });

      it('còn trong 30 ngày thì nhận như cũ; quá thì nhận lời cuối; mở lại ứng dụng thì gắn vào phiên', async () => {
        const row = await oldRow(1);
        expect(await push()).toEqual([1, [CONTENT]]);
        await ctx.prisma.pushSubscription.update({
          where: { id: row.id },
          data: { legacyUntil: new Date(Date.now() - 1) },
        });
        expect(await push()).toEqual([0, [LAST]]);
        expect(await push()).toEqual([0, []]);
        const agent = await login();
        expect(await resume(agent)).toEqual({ on: true });
        expect((await rows())[0]).toMatchObject({
          deviceId: (await devices(agent))[0].id,
          legacyUntil: null,
          endedAt: null,
        });
        expect(await push()).toEqual([1, [CONTENT]]);
      });

      it('máy dùng chung, người khác đăng nhập: không nhận tin lẫn lời cuối của người cũ; người cũ quay lại thì nhận tiếp', async () => {
        await oldRow(20);
        expect(await resume(await login('sv2@demo.test'))).toEqual({ on: false });
        expect(await push()).toEqual([0, []]);
        expect(await resume(await login())).toEqual({ on: true });
        expect(await push()).toEqual([1, [CONTENT]]);
      });

      it('đăng xuất từ xa một phiên cũ: không biết đăng ký nào là của nó nên ngưng mọi đăng ký chưa gắn phiên', async () => {
        await oldRow(20);
        await oldSession();
        const here = await login();
        await turnOn(here, `${endpoint}-2`);
        const target = (await devices(here)).find((d) => !d.current)!;
        await here.delete(`/api/me/devices/${target.id}`).expect(200);
        expect(await push()).toEqual([1, expect.arrayContaining([LAST, CONTENT])]);
        expect(await push()).toEqual([1, [CONTENT]]);
      });

      it('đăng xuất từ xa một phiên mới, hoặc tự đăng xuất: đăng ký cũ của máy khác vẫn nhận', async () => {
        await oldRow(20);
        const [here] = [await login(), await login()];
        await here.post('/api/me/devices/logout-others').expect(200);
        await here.post('/api/auth/logout').expect(200);
        expect(await push()).toEqual([1, [CONTENT]]);
      });
    });

    it('khóa tài khoản: mọi máy thoát, mọi đăng ký bị xóa, kể cả đăng ký cũ', async () => {
      const agents = [await login(), await login('sv1@demo.test', UA.samsung)];
      await turnOn(agents[0]);
      await turnOn(agents[1], `${endpoint}-2`);
      await ctx.prisma.pushSubscription.create({
        data: { userId: an.id, endpoint: `${endpoint}-3`, ...keys, legacyUntil: new Date(Date.now() + 1e9) },
      });
      await f.user({ email: 'admin@demo.test', role: 'ADMIN' });
      const admin = await loginAs(ctx, 'admin@demo.test');
      const res = await admin.post(`/api/admin/users/${an.id}/lock`).send({});
      expect(res.status).toBeLessThan(300);
      for (const agent of agents) expect((await agent.get('/api/me')).status).toBe(401);
      expect(await rows()).toEqual([]);
      expect(await push()).toEqual([0, []]);
    });
  });
});
