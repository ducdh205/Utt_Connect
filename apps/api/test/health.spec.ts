import { bootApp, type Ctx } from './helpers';

describe('GET /api/health', () => {
  let ctx: Ctx | undefined;
  afterEach(async () => {
    await ctx?.close();
    ctx = undefined;
  });

  it('200 khi DB và Redis chạy', async () => {
    ctx = await bootApp();
    const res = await ctx.http().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ db: 'ok', redis: 'ok' });
  });

  it('503 khi Redis tắt', async () => {
    ctx = await bootApp({ REDIS_URL: 'redis://127.0.0.1:1' });
    const res = await ctx.http().get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ db: 'ok', redis: 'down' });
  });

  it('503 khi DB tắt', async () => {
    ctx = await bootApp({ DATABASE_URL: 'postgresql://uttconnect:x@127.0.0.1:1/uttconnect_test' });
    const res = await ctx.http().get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ db: 'down', redis: 'ok' });
  });

  it('lỗi có dạng {code,message} tiếng Việt', async () => {
    ctx = await bootApp();
    const res = await ctx.http().get('/api/khong-co');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(res.body.message).toMatch(/Không tìm thấy/);
  });
});
