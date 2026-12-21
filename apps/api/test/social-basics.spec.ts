import { RedisService } from '../src/common/redis.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

/** Những thao tác cơ bản mà người dùng mạng xã hội quen có: sửa, thu hồi, xóa của mình, và được báo khi có tương tác. */
describe('sửa, thu hồi, xóa nội dung của mình và thông báo tương tác', () => {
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
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Hai' });
    return { sv1, sv2, a: await loginAs(ctx, 'sv1@demo.test'), b: await loginAs(ctx, 'sv2@demo.test') };
  }
  const notes = (userId: string, type: string) => ctx.prisma.notification.findMany({ where: { userId, type } });

  describe('sửa bài viết', () => {
    it('tác giả sửa được nội dung, bài có editedAt; người khác 403; từ tục 422', async () => {
      const { a, b } = await world();
      const post = (await a.post('/api/posts').send({ topic: 'STUDY', body: 'bản đầu' })).body;
      expect(post.editedAt).toBeNull();
      ctx.clock.advance(60_000);
      const res = await a.patch(`/api/posts/${post.id}`).send({ body: 'bản đã sửa', topic: 'QA' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ body: 'bản đã sửa', topic: 'QA', editedAt: expect.any(String) });
      expect((await b.get('/api/feed')).body.items[0]).toMatchObject({ body: 'bản đã sửa', editedAt: expect.any(String) });
      expect((await b.patch(`/api/posts/${post.id}`).send({ body: 'chiếm' })).status).toBe(403);
      expect((await a.patch(`/api/posts/${post.id}`).send({ body: 'đm' })).status).toBe(422);
      expect((await a.patch(`/api/posts/${post.id}`).send({ body: '  ' })).status).toBe(422);
    });
  });

  describe('mở một bài từ thông báo', () => {
    it('GET /api/posts/:id trả bài; bài đã ẩn hoặc id lạ thì 404', async () => {
      const { a, b } = await world();
      const post = (await a.post('/api/posts').send({ topic: 'STUDY', body: 'bài để mở' })).body;
      const res = await b.get(`/api/posts/${post.id}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: post.id, body: 'bài để mở' });
      expect((await b.get('/api/posts/00000000-0000-4000-8000-000000000000')).status).toBe(404);
      await a.delete(`/api/posts/${post.id}`);
      expect((await b.get(`/api/posts/${post.id}`)).status).toBe(404);
    });
  });

  describe('thu hồi tin nhắn', () => {
    it('người gửi thu hồi trong 24 giờ: tin biến mất với cả hai; người khác 403; quá 24 giờ 409', async () => {
      const { sv2, a, b } = await world();
      const dm = (await a.post('/api/conversations/direct').send({ userId: sv2.id })).body.id as string;
      const m1 = (await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'c1', body: 'gửi nhầm' })).body;
      expect((await b.delete(`/api/messages/${m1.id}`)).status).toBe(403);
      expect((await a.delete(`/api/messages/${m1.id}`)).status).toBe(200);
      expect(((await b.get(`/api/conversations/${dm}/messages`)).body.items as { id: string }[]).map((m) => m.id)).not.toContain(m1.id);

      const m2 = (await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'c2', body: 'cũ' })).body;
      // Giờ gửi tin do cơ sở dữ liệu đặt (đồng hồ thật), nên lùi giờ gửi thay vì tua đồng hồ giả.
      await ctx.prisma.message.update({ where: { id: m2.id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
      expect((await a.delete(`/api/messages/${m2.id}`)).status).toBe(409);
    });
  });

  describe('tin bán của mình', () => {
    const base = { title: 'Giáo trình CTDL', price: 50000, category: 'Giáo trình', photoIds: [] as string[] };

    it('có mô tả; người bán sửa, xóa, mở bán lại; người khác 403', async () => {
      const { a, b } = await world();
      const l = (await a.post('/api/market/listings').send({ ...base, description: 'Còn mới, giao ở thư viện' })).body;
      expect(l.description).toBe('Còn mới, giao ở thư viện');

      const edited = await a.patch(`/api/market/listings/${l.id}`).send({ price: 40000, description: 'Giảm giá' });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ price: 40000, description: 'Giảm giá', title: base.title });
      expect((await b.patch(`/api/market/listings/${l.id}`).send({ price: 1 })).status).toBe(403);
      expect((await a.patch(`/api/market/listings/${l.id}`).send({ category: 'Xe' })).status).toBe(422);

      expect((await a.post(`/api/market/listings/${l.id}/sold`).send({})).status).toBe(200);
      const reopened = await a.post(`/api/market/listings/${l.id}/reopen`).send({});
      expect(reopened.status).toBe(200);
      expect(reopened.body.status).toBe('OPEN');

      expect((await b.delete(`/api/market/listings/${l.id}`)).status).toBe(403);
      expect((await a.delete(`/api/market/listings/${l.id}`)).status).toBe(200);
      expect((await b.get(`/api/market/listings/${l.id}`)).status).toBe(404);
    });
  });

  describe('thông báo tương tác', () => {
    it('bình luận và thích bài của người khác thì tác giả được báo; tự thích bài mình thì không', async () => {
      const { sv1, sv2, a, b } = await world();
      const post = (await a.post('/api/posts').send({ topic: 'STUDY', body: 'bài của Một' })).body;
      await b.post(`/api/posts/${post.id}/comments`).send({ body: 'hay quá' });
      await b.post(`/api/posts/${post.id}/react`).send({});
      await a.post(`/api/posts/${post.id}/react`).send({});
      const commented = await notes(sv1.id, 'post.commented');
      expect(commented).toHaveLength(1);
      expect(commented[0].payload).toMatchObject({ url: `/?post=${post.id}`, body: expect.stringContaining('hay quá') });
      expect(await notes(sv1.id, 'post.reacted')).toHaveLength(1);
      expect(await notes(sv2.id, 'post.reacted')).toHaveLength(0);
      // Bỏ thích rồi thích lại không báo lần nữa.
      await b.delete(`/api/posts/${post.id}/react`);
      await b.post(`/api/posts/${post.id}/react`).send({});
      expect(await notes(sv1.id, 'post.reacted')).toHaveLength(1);
    });

    it('có người trả lời câu hỏi của mình thì được báo', async () => {
      const gv = await f.user({ role: 'LECTURER' });
      const section = await f.section({ lecturerId: gv.id });
      const { sv1, a, b } = await world();
      const q = (await a.post(`/api/courses/${section.courseId}/questions`).send({ title: 'Hỏi', body: 'nội dung' })).body;
      await b.post(`/api/questions/${q.id}/answers`).send({ body: 'trả lời đây' });
      await a.post(`/api/questions/${q.id}/answers`).send({ body: 'tự trả lời' });
      expect(await notes(sv1.id, 'question.answered')).toHaveLength(1);
    });
  });
});
