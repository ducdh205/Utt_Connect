import { RedisService } from '../src/common/redis.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const BAD = 'đm thằng lớp trưởng ngu như chó';
const CLEAN = 'Gửi mình tài liệu qua DM nhé';

describe('bộ lọc từ ngữ thô tục khi đăng nội dung', () => {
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
    const gv = await f.user({ role: 'LECTURER', email: 'gv@demo.test' });
    const sv1 = await f.user({ email: 'sv1@demo.test' });
    const sv2 = await f.user({ email: 'sv2@demo.test' });
    const section = await f.section({ lecturerId: gv.id });
    return { gv, sv1, sv2, section, a: await loginAs(ctx, 'sv1@demo.test'), b: await loginAs(ctx, 'sv2@demo.test') };
  }
  const blocked = (res: { status: number; body: { message?: string } }) => {
    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/từ ngữ không phù hợp/);
  };

  it('bài viết: chặn nội dung tục, cho qua nội dung sạch', async () => {
    const { a } = await world();
    blocked(await a.post('/api/posts').send({ topic: 'STUDY', body: BAD }));
    expect((await a.post('/api/posts').send({ topic: 'STUDY', body: CLEAN })).status).toBe(201);
    expect(await ctx.prisma.post.count()).toBe(1);
  });

  it('bình luận', async () => {
    const { sv1, b } = await world();
    const post = await ctx.prisma.post.create({ data: { authorId: sv1.id, topic: 'STUDY', body: 'bài' } });
    blocked(await b.post(`/api/posts/${post.id}/comments`).send({ body: 'ngu vãi l*n' }));
    expect(await ctx.prisma.comment.count()).toBe(0);
  });

  it('tin nhắn', async () => {
    const { sv2, a } = await world();
    const dm = (await a.post('/api/conversations/direct').send({ userId: sv2.id })).body.id as string;
    blocked(await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'c1', body: 'dit me may' }));
    expect((await a.post(`/api/conversations/${dm}/messages`).send({ clientId: 'c2', body: CLEAN })).status).toBe(201);
  });

  it('tin bán hàng', async () => {
    const { a } = await world();
    blocked(await a.post('/api/market/listings').send({ title: 'Bán sách đéo cần nữa', price: 1000, category: 'Giáo trình', photoIds: [] }));
  });

  it('câu hỏi và câu trả lời', async () => {
    const { section, a, b } = await world();
    blocked(await a.post(`/api/courses/${section.courseId}/questions`).send({ title: 'Hỏi', body: BAD }));
    blocked(await a.post(`/api/courses/${section.courseId}/questions`).send({ title: 'đcm khó quá', body: 'nội dung' }));
    const q = await a.post(`/api/courses/${section.courseId}/questions`).send({ title: 'Hỏi bài', body: 'nội dung' });
    expect(q.status).toBe(201);
    blocked(await b.post(`/api/questions/${q.body.id}/answers`).send({ body: BAD }));
  });

  it('tiểu sử trang cá nhân', async () => {
    const { a } = await world();
    blocked(await a.patch('/api/me/profile').send({ bio: BAD }));
  });
});
