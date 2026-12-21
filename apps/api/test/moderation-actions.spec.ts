import { RedisService } from '../src/common/redis.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

/** Thao tác sửa sai của kiểm duyệt (bỏ ẩn, gỡ hạn chế) và khóa tài khoản của quản trị. */
describe('kiểm duyệt: sửa sai và khóa tài khoản', () => {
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
    ctx.clock.set('2026-12-08T03:00:00Z');
  });

  async function world() {
    const admin = await f.user({ role: 'ADMIN', email: 'admin@demo.test' });
    const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test' });
    const mod2 = await f.user({ role: 'MODERATOR', email: 'mod2@demo.test' });
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test' });
    return { admin, mod, mod2, sv1, sv2 };
  }
  async function reportedPost(authorId: string, body = 'bài bị báo cáo') {
    const post = await ctx.prisma.post.create({ data: { authorId, topic: 'STUDY', body } });
    const rep = await (await loginAs(ctx, 'sv2@demo.test')).post('/api/reports').send({ targetType: 'POST', targetId: post.id, reason: 'Spam' });
    expect(rep.status).toBe(201);
    return { post, reportId: rep.body.id as string };
  }
  const feedBodies = async (email: string) => ((await (await loginAs(ctx, email)).get('/api/feed')).body.items as { body: string }[]).map((p) => p.body);

  it('nội dung đã ẩn vẫn hiện nguyên văn cho người điều hành (đánh dấu hidden)', async () => {
    const w = await world();
    const { reportId } = await reportedPost(w.sv1.id, 'nội dung gốc để làm bằng chứng');
    const mod = await loginAs(ctx, 'mod@demo.test');
    await mod.post(`/api/moderation/reports/${reportId}/hide`).send({});
    const list = await mod.get('/api/moderation/reports?status=RESOLVED');
    expect(list.body.items[0].target).toMatchObject({ summary: 'nội dung gốc để làm bằng chứng', hidden: true });
  });

  it('bỏ ẩn: nội dung hiện lại, báo cáo chuyển Đã bỏ qua, ghi nhật ký; báo cáo đang mở → 409', async () => {
    const w = await world();
    const { reportId } = await reportedPost(w.sv1.id, 'ẩn nhầm');
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post(`/api/moderation/reports/${reportId}/unhide`).send({})).status).toBe(409);
    await mod.post(`/api/moderation/reports/${reportId}/hide`).send({});
    expect(await feedBodies('sv2@demo.test')).not.toContain('ẩn nhầm');

    const res = await mod.post(`/api/moderation/reports/${reportId}/unhide`).send({ note: 'Ẩn nhầm' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'DISMISSED', target: { hidden: false } });
    expect(await feedBodies('sv2@demo.test')).toContain('ẩn nhầm');
    expect(await ctx.prisma.auditLog.count({ where: { action: 'post.unhide' } })).toBe(1);
    expect((await (await loginAs(ctx, 'sv2@demo.test')).post(`/api/moderation/reports/${reportId}/unhide`).send({})).status).toBe(403);
  });

  it('hạn chế kèm ẩn: một lần xử lý vừa ẩn nội dung vừa hạn chế tác giả', async () => {
    const w = await world();
    const { reportId } = await reportedPost(w.sv1.id, 'vi phạm');
    const mod = await loginAs(ctx, 'mod@demo.test');
    const res = await mod.post(`/api/moderation/reports/${reportId}/restrict`).send({ feature: 'POST', durationHours: 24, hide: true });
    expect(res.status).toBe(200);
    expect(await feedBodies('sv2@demo.test')).not.toContain('vi phạm');
    expect(await ctx.prisma.restriction.count({ where: { userId: w.sv1.id } })).toBe(1);
  });

  it('gỡ hạn chế sớm: danh sách hạn chế đang có, gỡ xong đăng bài lại được, người bị hạn chế được báo', async () => {
    const w = await world();
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.sv1.id, feature: 'POST', durationHours: 720 })).status).toBe(201);
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    expect((await sv1.post('/api/posts').send({ topic: 'STUDY', body: 'thử' })).status).toBe(403);

    const list = await mod.get(`/api/moderation/restrictions?userId=${w.sv1.id}`);
    expect(list.status).toBe(200);
    expect(list.body.items).toEqual([expect.objectContaining({ userId: w.sv1.id, feature: 'POST', userName: 'Sinh Viên Một' })]);

    expect((await sv1.delete(`/api/moderation/restrictions/${list.body.items[0].id}`)).status).toBe(403);
    expect((await mod.delete(`/api/moderation/restrictions/${list.body.items[0].id}`)).status).toBe(200);
    expect((await sv1.post('/api/posts').send({ topic: 'STUDY', body: 'thử' })).status).toBe(201);
    expect((await mod.get(`/api/moderation/restrictions?userId=${w.sv1.id}`)).body.items).toEqual([]);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'user.unrestrict' } })).toBe(1);
    expect(await ctx.prisma.notification.count({ where: { userId: w.sv1.id, type: 'user.unrestricted' } })).toBe(1);
  });

  it('người điều hành không hạn chế được người điều hành khác; quản trị thì được', async () => {
    const w = await world();
    const mod = await loginAs(ctx, 'mod@demo.test');
    expect((await mod.post('/api/moderation/restrictions').send({ userId: w.mod2.id, feature: 'POST', durationHours: 1 })).status).toBe(403);
    const admin = await loginAs(ctx, 'admin@demo.test');
    expect((await admin.post('/api/moderation/restrictions').send({ userId: w.mod2.id, feature: 'POST', durationHours: 1 })).status).toBe(201);
  });

  it('khóa tài khoản: đăng xuất mọi phiên, không đăng nhập lại được; mở khóa thì dùng lại được', async () => {
    const w = await world();
    const sv1 = await loginAs(ctx, 'sv1@demo.test');
    expect((await sv1.get('/api/me')).status).toBe(200);
    const admin = await loginAs(ctx, 'admin@demo.test');
    expect((await (await loginAs(ctx, 'mod@demo.test')).post(`/api/admin/users/${w.sv1.id}/lock`).send({})).status).toBe(403);
    expect((await admin.post(`/api/admin/users/${w.admin.id}/lock`).send({})).status).toBe(403);

    expect((await admin.post(`/api/admin/users/${w.sv1.id}/lock`).send({ reason: 'Lừa đảo' })).status).toBe(200);
    expect((await sv1.get('/api/me')).status).toBe(401);
    const relogin = await ctx
      .http()
      .post('/api/auth/demo')
      .send({ email: 'sv1@demo.test', passcode: process.env.DEMO_PASSCODE });
    expect(relogin.status).toBe(403);
    expect(relogin.body.message).toMatch(/bị khóa/);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'user.lock' } })).toBe(1);

    expect((await admin.post(`/api/admin/users/${w.sv1.id}/unlock`).send({})).status).toBe(200);
    expect((await (await loginAs(ctx, 'sv1@demo.test')).get('/api/me')).status).toBe(200);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'user.unlock' } })).toBe(1);
  });

  it('quản trị tìm người dùng theo email, thấy trạng thái, kể cả tài khoản đã khóa', async () => {
    const w = await world();
    const admin = await loginAs(ctx, 'admin@demo.test');
    await admin.post(`/api/admin/users/${w.sv1.id}/lock`).send({});
    const res = await admin.get('/api/admin/users?q=sv1@demo');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([expect.objectContaining({ id: w.sv1.id, email: 'sv1@demo.test', status: 'LOCKED', role: 'STUDENT' })]);
  });
});
