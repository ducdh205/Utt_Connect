import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Response } from 'supertest';
import { loadEnv } from '../src/config/env';
import { RedisService } from '../src/config/redis.service';
import { AuthService } from '../src/services/auth/auth.service';
import { DEFAULT_DEMO_PASSCODE, DEFAULT_DEMO_STAFF_PASSCODE, demoAttemptKey, weakDemoPasscodes } from '../src/services/auth/demo-login.service';
import { SessionService } from '../src/services/auth/session.service';
import { makeFactories } from './factories';
import { signToken, TEST_NONCE, type Claims } from './fixtures/keys';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

function cookiesOf(res: Response): string[] {
  const raw = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  return raw ? (Array.isArray(raw) ? raw : [raw]) : [];
}

describe('xác minh danh tính (verifyIdentity)', () => {
  let ctx: Ctx;
  let auth: AuthService;
  let f: ReturnType<typeof makeFactories>;

  beforeAll(async () => {
    ctx = await bootApp();
    auth = ctx.app.get(AuthService);
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  const rejects = (p: Promise<unknown>, status: number) =>
    expect(p).rejects.toMatchObject({ status, message: expect.stringMatching(/\S/) });

  it('Google thiếu hd → 403', async () => {
    const t = await signToken('google', { hd: undefined });
    await rejects(auth.verifyIdentity('google', t, TEST_NONCE), 403);
  });

  it('Google sai hd → 403', async () => {
    const t = await signToken('google', { hd: 'gmail.com' });
    await rejects(auth.verifyIdentity('google', t, TEST_NONCE), 403);
  });

  it('Google email_verified=false → 403', async () => {
    const t = await signToken('google', { email_verified: false });
    await rejects(auth.verifyIdentity('google', t, TEST_NONCE), 403);
  });

  it('Microsoft sai tid → 403 kể cả email là email trường', async () => {
    await f.user({ role: 'STUDENT', email: 'sv.moi@student.demo.test' });
    const t = await signToken('microsoft', { tid: 'tenant-la', email: 'sv.moi@student.demo.test' });
    await rejects(auth.verifyIdentity('microsoft', t, TEST_NONCE), 403);
    expect(await ctx.prisma.user.count({ where: { providerSubject: { not: null } } })).toBe(0);
  });

  it('Sinh viên vào bằng Google → 403', async () => {
    await f.user({ role: 'STUDENT', email: 'sv1@demo.test' });
    const t = await signToken('google', { email: 'sv1@demo.test' });
    await rejects(auth.verifyIdentity('google', t, TEST_NONCE), 403);
  });

  it('Giảng viên vào bằng Microsoft → 403', async () => {
    await f.user({ role: 'LECTURER', email: 'gv1@demo.test' });
    const t = await signToken('microsoft', { preferred_username: 'gv1@demo.test' });
    await rejects(auth.verifyIdentity('microsoft', t, TEST_NONCE), 403);
  });

  it.each<[string, Claims, string | undefined, 'stranger' | undefined]>([
    ['aud', { aud: 'client-khac' }, undefined, undefined],
    ['iss', { iss: 'https://evil.example' }, undefined, undefined],
    ['exp', { exp: Math.floor(Date.now() / 1000) - 60 }, undefined, undefined],
    ['nonce', {}, 'nonce-khac', undefined],
    ['chữ ký', {}, undefined, 'stranger'],
  ])('sai %s → 401', async (_name, claims, nonce, signer) => {
    const t = await signToken('google', claims, signer);
    await rejects(auth.verifyIdentity('google', t, nonce ?? TEST_NONCE), 401);
  });

  it('Google hợp lệ, đúng hd, chưa có trong danh sách → tạo LECTURER PENDING với nameSearch', async () => {
    const t = await signToken('google', { name: 'Trần Đức Minh' });
    const user = await auth.verifyIdentity('google', t, TEST_NONCE);
    expect(user).toMatchObject({ role: 'LECTURER', status: 'PENDING', email: 'gv.moi@lecturer.demo.test' });
    expect(user.nameSearch).toBe('tran duc minh');
  });

  it('Google: người dùng đã gắn providerSubject khác → 403, đúng sub → vào được', async () => {
    await f.user({ role: 'LECTURER', email: 'gv1@demo.test' });
    await auth.verifyIdentity('google', await signToken('google', { email: 'gv1@demo.test', sub: 'sub-a' }), TEST_NONCE);
    await rejects(
      auth.verifyIdentity('google', await signToken('google', { email: 'gv1@demo.test', sub: 'sub-b' }), TEST_NONCE),
      403,
    );
    const again = await auth.verifyIdentity('google', await signToken('google', { email: 'gv1@demo.test', sub: 'sub-a' }), TEST_NONCE);
    expect(again.providerSubject).toBe('sub-a');
  });

  it('Google khớp giảng viên có sẵn theo email, giữ nguyên trạng thái ACTIVE', async () => {
    const gv = await f.user({ role: 'LECTURER', email: 'gv1@demo.test' });
    const t = await signToken('google', { email: 'GV1@demo.test' });
    const user = await auth.verifyIdentity('google', t, TEST_NONCE);
    expect(user).toMatchObject({ id: gv.id, status: 'ACTIVE' });
  });

  it('Microsoft lần đầu khớp preferred_username, lần sau theo oid', async () => {
    const sv = await f.user({ role: 'STUDENT', email: 'sv.moi@student.demo.test' });
    const first = await auth.verifyIdentity('microsoft', await signToken('microsoft'), TEST_NONCE);
    expect(first).toMatchObject({ id: sv.id, provider: 'microsoft', providerSubject: 'ms-oid-1', status: 'ACTIVE' });
    const second = await auth.verifyIdentity(
      'microsoft',
      await signToken('microsoft', { preferred_username: 'doi.ten@student.demo.test' }),
      TEST_NONCE,
    );
    expect(second.id).toBe(sv.id);
    expect(await ctx.prisma.user.count()).toBe(1);
  });

  it('Microsoft không dùng claim email để khớp', async () => {
    await f.user({ role: 'STUDENT', email: 'nan.nhan@student.demo.test' });
    const t = await signToken('microsoft', { email: 'nan.nhan@student.demo.test' });
    const user = await auth.verifyIdentity('microsoft', t, TEST_NONCE);
    expect(user.email).toBe('sv.moi@student.demo.test');
    expect(user.status).toBe('PENDING');
  });

  it('đúng tổ chức nhưng ngoài danh sách → PENDING; chỉ /api/me và logout dùng được', async () => {
    const user = await auth.verifyIdentity('microsoft', await signToken('microsoft'), TEST_NONCE);
    expect(user).toMatchObject({ role: 'STUDENT', status: 'PENDING' });
    const sid = await ctx.app.get(SessionService).create(user.id);
    const agent = ctx.http();
    const cookie = `sid=${sid}`;
    const other = await f.user();

    const blocked = await agent.get(`/api/users/${other.id}`).set('Cookie', cookie);
    expect(blocked.status).toBe(403);
    expect(blocked.body).toEqual({ code: 'FORBIDDEN', message: expect.stringContaining('chờ') });
    const me = await agent.get('/api/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: user.id, status: 'PENDING' });
    expect((await agent.post('/api/auth/logout').set('Cookie', cookie)).status).toBe(200);
  });
});

describe('phiên đăng nhập và phân quyền', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.app.get(RedisService).client.flushdb();
    await f.user({ email: 'sv1@demo.test', role: 'STUDENT' });
    await f.user({ email: 'admin@demo.test', role: 'ADMIN' });
  });

  it('chưa đăng nhập gọi /api/me → 401 có {code, message} tiếng Việt', async () => {
    const res = await ctx.http().get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ code: 'UNAUTHENTICATED', message: 'Bạn chưa đăng nhập hoặc phiên đã hết hạn.' });
  });

  it('STUDENT gọi API ADMIN → 403, ADMIN → 200', async () => {
    const sv = await loginAs(ctx, 'sv1@demo.test');
    const denied = await sv.get('/api/admin/ping');
    expect(denied.status).toBe(403);
    expect(denied.body).toEqual({ code: 'FORBIDDEN', message: 'Bạn không có quyền thực hiện thao tác này.' });
    const admin = await loginAs(ctx, 'admin@demo.test');
    const ok = await admin.get('/api/admin/ping');
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ ok: true });
  });

  it('/api/health vẫn mở cho người chưa đăng nhập', async () => {
    expect((await ctx.http().get('/api/health')).status).toBe(200);
  });

  it('logout → cookie cũ gọi /api/me → 401, và phát sự kiện auth.logout', async () => {
    const events: unknown[] = [];
    ctx.app.get(EventEmitter2).on('auth.logout', (e: unknown) => events.push(e));
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const me = await agent.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ email: 'sv1@demo.test', role: 'STUDENT' });
    const sid = await ctx.app.get(RedisService).client.keys('sess:*');
    expect(sid).toHaveLength(1);

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect(events).toEqual([{ userId: me.body.id, sid: sid[0].replace('sess:', '') }]);

    const stale = await ctx.http().get('/api/me').set('Cookie', `sid=${sid[0].replace('sess:', '')}`);
    expect(stale.status).toBe(401);
    expect(await ctx.app.get(RedisService).client.keys('sess:*')).toHaveLength(0);
  });

  it('phiên sống 30 ngày trong Redis và destroyAllFor xóa mọi phiên của người đó', async () => {
    const sessions = ctx.app.get(SessionService);
    const redis = ctx.app.get(RedisService).client;
    const u = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'sv1@demo.test' } });
    const a = await sessions.create(u.id);
    const b = await sessions.create(u.id);
    expect(a).not.toBe(b);
    const ttl = await redis.ttl(`sess:${a}`);
    expect(ttl).toBeGreaterThan(30 * 86400 - 10);
    expect(ttl).toBeLessThanOrEqual(30 * 86400);
    expect(await sessions.get(a)).toEqual({ id: u.id, role: 'STUDENT', status: 'ACTIVE', sid: a });
    await sessions.destroyAllFor(u.id);
    expect(await sessions.get(a)).toBeNull();
    expect(await sessions.get(b)).toBeNull();
  });

  it('đổi vai trò trong DB có hiệu lực ngay ở phiên đang mở', async () => {
    const agent = await loginAs(ctx, 'sv1@demo.test');
    await ctx.prisma.user.update({ where: { email: 'sv1@demo.test' }, data: { role: 'ADMIN' } });
    expect((await agent.get('/api/admin/ping')).status).toBe(200);
  });
});

describe('đăng nhập demo', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  const demo = (c: Ctx, body: unknown, ip = '10.1.1.1', extra: Record<string, string> = {}) =>
    c.http().post('/api/auth/demo').set('X-Forwarded-For', ip).set(extra).send(body as object);

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.app.get(RedisService).client.flushdb();
    await f.user({ email: 'sv1@demo.test', role: 'STUDENT' });
    await f.user({ email: 'admin@demo.test', role: 'ADMIN' });
    await f.user({ email: 'mod@demo.test', role: 'MODERATOR' });
  });

  it('GET /api/auth/config công khai, báo chế độ demo', async () => {
    const res = await ctx.http().get('/api/auth/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ demo: true, google: true, microsoft: true });
    const off = await bootApp({ DEMO_MODE: 'false' });
    try {
      expect((await off.http().get('/api/auth/config')).body.demo).toBe(false);
    } finally {
      await off.close();
    }
  });

  it('đúng mã → 200, đặt cookie sid HttpOnly SameSite=Lax (không Secure khi APP_ORIGIN là http)', async () => {
    const res = await demo(ctx, { email: 'SV1@demo.test', passcode: process.env.DEMO_PASSCODE });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'sv1@demo.test', role: 'STUDENT' });
    const c = cookiesOf(res).find((x) => x.startsWith('sid='))!;
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).not.toMatch(/Secure/i);
    expect(c).toMatch(/Max-Age=2592000/);
  });

  it('X-Forwarded-Proto https + APP_ORIGIN https → cookie có Secure, HttpOnly, SameSite=Lax', async () => {
    const https = await bootApp({ APP_ORIGIN: 'https://uttconnect.example' });
    try {
      const res = await demo(https, { email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE }, '10.2.2.2', {
        'X-Forwarded-Proto': 'https',
      });
      expect(res.status).toBe(200);
      const c = cookiesOf(res).find((x) => x.startsWith('sid='))!;
      expect(c).toMatch(/; Secure/i);
      expect(c).toMatch(/HttpOnly/i);
      expect(c).toMatch(/SameSite=Lax/i);
    } finally {
      await https.close();
    }
  });

  it('DEMO_MODE=false → POST /api/auth/demo 404', async () => {
    const off = await bootApp({ DEMO_MODE: 'false' });
    try {
      const res = await demo(off, { email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE });
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'NOT_FOUND' });
    } finally {
      await off.close();
    }
  });

  it('demo sai passcode → 401', async () => {
    const res = await demo(ctx, { email: 'sv1@demo.test', passcode: 'sai' });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ code: 'UNAUTHENTICATED', message: 'Email hoặc mã truy cập không đúng.' });
  });

  it('email không tồn tại → 401 cùng thông báo', async () => {
    const res = await demo(ctx, { email: 'khong.co@demo.test', passcode: process.env.DEMO_PASSCODE });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Email hoặc mã truy cập không đúng.');
  });

  it('passcode sinh viên vào admin@ hoặc mod@ → 401; mã staff vào được', async () => {
    expect((await demo(ctx, { email: 'admin@demo.test', passcode: process.env.DEMO_PASSCODE })).status).toBe(401);
    expect((await demo(ctx, { email: 'mod@demo.test', passcode: process.env.DEMO_PASSCODE })).status).toBe(401);
    expect((await demo(ctx, { email: 'admin@demo.test', passcode: process.env.DEMO_STAFF_PASSCODE })).status).toBe(200);
  });

  it('15 lần sai song song → tối đa 10 lần không bị 429 (giữ chỗ nguyên tử)', async () => {
    const results = await Promise.all(
      Array.from({ length: 15 }, () => demo(ctx, { email: 'admin@demo.test', passcode: 'sai' }, '10.6.6.6')),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s !== 429).length).toBeLessThanOrEqual(10);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(5);
  });

  it('JSON hỏng → 400 có {code, message} tiếng Việt, không lộ chi tiết', async () => {
    const res = await ctx
      .http()
      .post('/api/auth/demo')
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'VALIDATION', message: 'Yêu cầu không hợp lệ.' });
  });

  it('thiếu email hoặc passcode → 422 có message', async () => {
    const res = await demo(ctx, { email: 'sv1@demo.test' });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ code: 'VALIDATION', message: expect.stringMatching(/\S/) });
  });

  it('lần thử thứ 11 trong 15 phút → 429, IP khác không bị ảnh hưởng, đăng nhập đúng không bị tính', async () => {
    for (let i = 0; i < 12; i++) {
      expect((await demo(ctx, { email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE }, '10.5.5.5')).status).toBe(200);
    }
    for (let i = 1; i <= 10; i++) {
      expect((await demo(ctx, { email: 'sv1@demo.test', passcode: 'sai' }, '10.3.3.3')).status).toBe(401);
    }
    const eleventh = await demo(ctx, { email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE }, '10.3.3.3');
    expect(eleventh.status).toBe(429);
    expect(eleventh.body).toMatchObject({ code: 'RATE_LIMITED', message: expect.stringMatching(/\S/) });
    expect((await demo(ctx, { email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE }, '10.4.4.4')).status).toBe(200);
    const ttl = await ctx.app.get(RedisService).client.ttl('demo:ip:10.3.3.3');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(900);
  });
});

describe('cấu hình môi trường', () => {
  const base = { DATABASE_URL: 'x', REDIS_URL: 'x', S3_ENDPOINT: 'x', S3_ACCESS_KEY: 'x', S3_SECRET_KEY: 'x' };

  it('production + DEMO_MODE → loadEnv từ chối', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', DEMO_MODE: 'true' })).toThrow(/DEMO_MODE/);
  });

  it('production + DEMO_MODE → bootApp không khởi động', async () => {
    await expect(bootApp({ NODE_ENV: 'production', DEMO_MODE: 'true' })).rejects.toThrow(/DEMO_MODE/);
  });
});

describe('đăng nhập Google/Microsoft qua OAuth', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });
  afterEach(() => jest.restoreAllMocks());

  it('start chuyển tới nhà cung cấp, lưu state và nonce 10 phút vào Redis', async () => {
    const res = await ctx.http().get('/api/auth/google/start');
    expect(res.status).toBe(302);
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('test-google-client');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:8080/api/auth/google/callback');
    const state = url.searchParams.get('state')!;
    const redis = ctx.app.get(RedisService).client;
    expect(JSON.parse((await redis.get(`oauth:${state}`))!)).toEqual({ provider: 'google', nonce: url.searchParams.get('nonce') });
    const ttl = await redis.ttl(`oauth:${state}`);
    expect(ttl).toBeGreaterThan(590);
    expect(ttl).toBeLessThanOrEqual(600);
  });

  it('nhà cung cấp lạ → 404', async () => {
    expect((await ctx.http().get('/api/auth/facebook/start')).status).toBe(404);
  });

  it('callback đổi code lấy id_token, tạo phiên, chuyển tới /pending khi người dùng PENDING', async () => {
    const agent = ctx.http();
    const start = await agent.get('/api/auth/microsoft/start');
    const url = new URL(start.headers.location);
    const state = url.searchParams.get('state')!;
    const nonce = url.searchParams.get('nonce')!;
    const idToken = await signToken('microsoft', { nonce });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id_token: idToken }), { status: 200 }));

    const res = await agent.get('/api/auth/microsoft/callback').query({ code: 'abc', state });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/pending');
    expect(cookiesOf(res).some((c) => c.startsWith('sid='))).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('login.microsoftonline.com/test-tenant-id/oauth2/v2.0/token');
    expect((await agent.get('/api/me')).body).toMatchObject({ status: 'PENDING', role: 'STUDENT' });
    // state chỉ dùng một lần
    const replay = await agent.get('/api/auth/microsoft/callback').query({ code: 'abc', state });
    expect(replay.headers.location).toMatch(/^\/login\?error=/);
  });

  it('callback với state lạ hoặc thiếu cookie → về /login?error=', async () => {
    const res = await ctx.http().get('/api/auth/google/callback').query({ code: 'abc', state: 'khong-co' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login\?error=/);
  });

  it('callback bị từ chối vì sai tổ chức → về /login?error=forbidden, không có phiên', async () => {
    const agent = ctx.http();
    const start = await agent.get('/api/auth/google/start');
    const url = new URL(start.headers.location);
    const idToken = await signToken('google', { nonce: url.searchParams.get('nonce')!, hd: 'gmail.com' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id_token: idToken }), { status: 200 }));
    const res = await agent.get('/api/auth/google/callback').query({ code: 'abc', state: url.searchParams.get('state')! });
    expect(res.headers.location).toBe('/login?error=forbidden');
    expect(cookiesOf(res).some((c) => c.startsWith('sid=') && !/Max-Age=0|Expires=Thu, 01 Jan 1970/.test(c))).toBe(false);
  });
});

describe('khóa giới hạn thử theo IP thật của người dùng (sau Caddy)', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  const wrong = (c: Ctx, xff: string, email = 'sv1@demo.test') =>
    c.http().post('/api/auth/demo').set('X-Forwarded-For', xff).send({ email, passcode: 'sai' });
  const keys = (c: Ctx) => c.app.get(RedisService).client.keys('demo:ip:*');

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await ctx.app.get(RedisService).client.flushdb();
    await f.user({ email: 'sv1@demo.test', role: 'STUDENT' });
  });

  it('demoAttemptKey: bỏ tiền tố ::ffff:, IPv6 gộp theo /64', () => {
    expect(demoAttemptKey('::ffff:10.1.2.3')).toBe('demo:ip:10.1.2.3');
    expect(demoAttemptKey('203.0.113.7')).toBe('demo:ip:203.0.113.7');
    expect(demoAttemptKey('2001:db8:1:2:aaaa::1')).toBe(demoAttemptKey('2001:db8:1:2:bbbb:cccc:dddd:2'));
    expect(demoAttemptKey('2001:db8:1:2::1')).not.toBe(demoAttemptKey('2001:db8:1:3::1'));
    expect(demoAttemptKey('2001:db8:1:2::1')).toBe('demo:ip:2001:db8:1:2::/64');
  });

  it('proxy tin cậy (Caddy) gửi X-Forwarded-For một IP → khóa theo IP đó; chuỗi nhiều IP thì chỉ lấy chặng Caddy thêm vào', async () => {
    expect((await wrong(ctx, '198.51.100.20')).status).toBe(401);
    expect((await wrong(ctx, '203.0.113.99, 198.51.100.21')).status).toBe(401);
    expect((await keys(ctx)).sort()).toEqual(['demo:ip:198.51.100.20', 'demo:ip:198.51.100.21']);
  });

  it('kết nối không qua proxy tin cậy → bỏ qua X-Forwarded-For giả, khóa theo địa chỉ kết nối', async () => {
    const direct = await bootApp({ TRUST_PROXY: '10.255.255.0/24' });
    try {
      await makeFactories(direct.prisma).user({ email: 'sv9@demo.test', role: 'STUDENT' });
      expect((await wrong(direct, '198.51.100.30', 'sv9@demo.test')).status).toBe(401);
      expect((await wrong(direct, '198.51.100.31', 'sv9@demo.test')).status).toBe(401);
      const k = await keys(direct);
      expect(k).toEqual(['demo:ip:127.0.0.1']);
      expect(await direct.app.get(RedisService).client.get(k[0])).toBe('2');
    } finally {
      await direct.close();
    }
  });

  it('email không tồn tại bị tính như mã sai (không lộ tài khoản), chỉ khóa đúng IP đó; người khác vẫn đăng nhập được', async () => {
    for (let i = 0; i < 5; i++) expect((await wrong(ctx, '198.51.100.40', 'khong.co@demo.test')).status).toBe(401);
    for (let i = 0; i < 5; i++) expect((await wrong(ctx, '198.51.100.40')).status).toBe(401);
    const locked = await ctx.http().post('/api/auth/demo').set('X-Forwarded-For', '198.51.100.40').send({ email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE });
    expect(locked.status).toBe(429);
    const other = await ctx.http().post('/api/auth/demo').set('X-Forwarded-For', '198.51.100.41').send({ email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE });
    expect(other.status).toBe(200);
  });
});

describe('mã truy cập demo yếu khi chạy công khai (https)', () => {
  let f: ReturnType<typeof makeFactories>;
  const login = (c: Ctx, email: string, passcode: string) =>
    c.http().post('/api/auth/demo').set('X-Forwarded-For', '10.77.0.1').send({ email, passcode });

  it.each([
    ['DEMO_PASSCODE mặc định', { DEMO_PASSCODE: DEFAULT_DEMO_PASSCODE }],
    ['DEMO_STAFF_PASSCODE mặc định', { DEMO_STAFF_PASSCODE: DEFAULT_DEMO_STAFF_PASSCODE }],
    ['DEMO_PASSCODE ngắn hơn 8 ký tự', { DEMO_PASSCODE: 'abc1234' }],
  ])('APP_ORIGIN https + %s → từ chối đăng nhập demo bằng thông báo tiếng Việt', async (_name, env) => {
    const c = await bootApp({ APP_ORIGIN: 'https://uttconnect.example', ...env });
    try {
      f = makeFactories(c.prisma);
      await resetDb(c.prisma);
      await f.user({ email: 'sv1@demo.test', role: 'STUDENT' });
      const passcode = (env as Record<string, string>).DEMO_PASSCODE ?? process.env.DEMO_PASSCODE!;
      const res = await login(c, 'sv1@demo.test', passcode);
      expect(res.status).toBe(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(res.body.message).toMatch(/mã truy cập/);
      expect(cookiesOf(res).find((x) => x.startsWith('sid='))).toBeUndefined();
    } finally {
      await c.close();
    }
  });

  it('APP_ORIGIN http (máy cục bộ) với mã mặc định → vẫn đăng nhập được', async () => {
    const c = await bootApp({ APP_ORIGIN: 'http://localhost:8080', DEMO_PASSCODE: DEFAULT_DEMO_PASSCODE });
    try {
      await resetDb(c.prisma);
      await makeFactories(c.prisma).user({ email: 'sv1@demo.test', role: 'STUDENT' });
      expect((await login(c, 'sv1@demo.test', DEFAULT_DEMO_PASSCODE)).status).toBe(200);
    } finally {
      await c.close();
    }
  });

  it('weakDemoPasscodes liệt kê đúng biến yếu, chỉ khi https', () => {
    const base = loadEnv({ DATABASE_URL: 'x', REDIS_URL: 'x', S3_ENDPOINT: 'x', S3_ACCESS_KEY: 'x', S3_SECRET_KEY: 'x', DEMO_MODE: 'true' });
    expect(weakDemoPasscodes({ ...base, APP_ORIGIN: 'https://a.example', DEMO_PASSCODE: 'mot-ma-dai-du', DEMO_STAFF_PASSCODE: DEFAULT_DEMO_STAFF_PASSCODE })).toEqual(['DEMO_STAFF_PASSCODE']);
    expect(weakDemoPasscodes({ ...base, APP_ORIGIN: 'https://a.example', DEMO_PASSCODE: 'mot-ma-dai-du', DEMO_STAFF_PASSCODE: 'ma-staff-dai-du' })).toEqual([]);
    expect(weakDemoPasscodes({ ...base, APP_ORIGIN: 'http://localhost:8080', DEMO_PASSCODE: 'x', DEMO_STAFF_PASSCODE: 'y' })).toEqual([]);
  });
});

describe('đăng xuất khi phiên đã mất', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());

  it('cookie sid cũ (phiên đã bị xóa) → logout 200 và xóa cookie', async () => {
    const res = await ctx.http().post('/api/auth/logout').set('Cookie', 'sid=khong-con-phien');
    expect(res.status).toBe(200);
    expect(cookiesOf(res).find((x) => x.startsWith('sid='))).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('trang tự thấy hết phiên: phiên đã mất thì xóa cookie; còn sống thì cho biết là ai và không đụng tới gì', async () => {
    await resetDb(ctx.prisma);
    const u = await makeFactories(ctx.prisma).user({ email: 'sv1@demo.test' });
    const dead = await ctx.http().post('/api/auth/expired').set('Cookie', 'sid=khong-con-phien');
    expect([dead.status, dead.body]).toEqual([200, { user: null }]);
    expect(cookiesOf(dead).find((x) => x.startsWith('sid='))).toMatch(/Expires=Thu, 01 Jan 1970/);

    const agent = await loginAs(ctx, 'sv1@demo.test');
    const live = await agent.post('/api/auth/expired');
    expect([live.status, live.body]).toEqual([200, { user: { id: u.id, status: 'ACTIVE' } }]);
    expect(cookiesOf(live)).toEqual([]);
    expect((await agent.get('/api/me')).status).toBe(200);
  });
});
