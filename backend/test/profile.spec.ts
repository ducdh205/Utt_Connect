import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

type Agent = Awaited<ReturnType<typeof loginAs>>;

describe('hồ sơ: ảnh đại diện, ảnh bìa, giới thiệu, bài viết theo người', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function upload(agent: Agent, buf = PNG, name = 'a.png') {
    const res = await agent.post('/api/uploads').attach('file', buf, name);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function two() {
    const a = await f.user({ email: 'a@demo.test', name: 'Người A' });
    const b = await f.user({ email: 'b@demo.test', name: 'Người B' });
    return { a, b, ga: await loginAs(ctx, 'a@demo.test'), gb: await loginAs(ctx, 'b@demo.test') };
  }

  it('PATCH /me/profile đặt bio, avatar, bìa; hồ sơ và /me trả url; người khác xem được ảnh', async () => {
    const { a, ga, gb } = await two();
    const avatarId = await upload(ga);
    const coverId = await upload(ga);
    const res = await ga.patch('/api/me/profile').send({ bio: '  Thích code  ', avatarId, coverId });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ bio: 'Thích code', avatarUrl: `/api/attachments/${avatarId}/content`, coverUrl: `/api/attachments/${coverId}/content` });

    const me = await ga.get('/api/me');
    expect(me.body.avatarUrl).toBe(`/api/attachments/${avatarId}/content`);

    const prof = await gb.get(`/api/users/${a.id}`);
    expect(prof.body).toMatchObject({ bio: 'Thích code', avatarUrl: `/api/attachments/${avatarId}/content`, coverUrl: `/api/attachments/${coverId}/content` });
    expect((await gb.get(`/api/attachments/${avatarId}/content`)).status).toBe(200);
    expect((await gb.get(`/api/attachments/${coverId}/content`)).status).toBe(200);
  });

  it('bỏ ảnh bằng null; bio rỗng thành null', async () => {
    const { ga } = await two();
    const avatarId = await upload(ga);
    await ga.patch('/api/me/profile').send({ avatarId, bio: 'x' });
    const res = await ga.patch('/api/me/profile').send({ avatarId: null, bio: '   ' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ avatarUrl: null, bio: null });
  });

  it('từ chối ảnh của người khác, tệp không phải ảnh, ảnh đã dùng, bio quá dài', async () => {
    const { ga, gb } = await two();
    const others = await upload(gb);
    expect((await ga.patch('/api/me/profile').send({ avatarId: others })).status).toBe(422);
    const pdf = await upload(ga, PDF, 'a.pdf');
    expect((await ga.patch('/api/me/profile').send({ coverId: pdf })).status).toBe(422);
    const img = await upload(ga);
    const post = await ga.post('/api/posts').send({ topic: 'LIFE', body: 'có ảnh', imageIds: [img] });
    expect(post.status).toBe(201);
    expect((await ga.patch('/api/me/profile').send({ avatarId: img })).status).toBe(422);
    expect((await ga.patch('/api/me/profile').send({ bio: 'x'.repeat(301) })).status).toBe(422);
  });

  it('tác giả bài viết, bình luận, tin nhắn và người trong hội thoại mang avatarUrl', async () => {
    const { a, ga, gb } = await two();
    const avatarId = await upload(ga);
    await ga.patch('/api/me/profile').send({ avatarId });
    const url = `/api/attachments/${avatarId}/content`;
    const post = await ga.post('/api/posts').send({ topic: 'LIFE', body: 'xin chào' });
    expect(post.body.author.avatarUrl).toBe(url);
    const feed = await gb.get('/api/feed');
    expect(feed.body.items[0].author.avatarUrl).toBe(url);
    const c = await ga.post(`/api/posts/${post.body.id}/comments`).send({ body: 'hi' });
    expect(c.body.author.avatarUrl).toBe(url);

    const conv = await gb.post('/api/conversations/direct').send({ userId: a.id });
    expect([200, 201]).toContain(conv.status);
    const list = await gb.get('/api/conversations');
    expect((list.body.items ?? list.body)[0].peer.avatarUrl).toBe(url);
  });

  it('GET /users/:id/posts: chỉ bài của người đó (không gồm bài thay mặt trang, bài ẩn), phân trang', async () => {
    const { a, b, gb } = await two();
    const base = new Date('2026-12-01T00:00:00Z').getTime();
    for (let i = 0; i < 3; i++) {
      await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'LIFE', body: `A${i}`, createdAt: new Date(base + i * 1000) } });
    }
    await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'LIFE', body: 'ẩn', hiddenAt: new Date(), createdAt: new Date(base + 9000) } });
    await ctx.prisma.post.create({ data: { authorId: b.id, topic: 'LIFE', body: 'B0' } });
    const page = await ctx.prisma.page.create({ data: { name: 'CLB Tin học', kind: 'CLUB' } });
    await ctx.prisma.post.create({ data: { authorId: a.id, pageId: page.id, topic: 'LIFE', body: 'trang' } });

    const p1 = await gb.get(`/api/users/${a.id}/posts?limit=2`);
    expect(p1.status).toBe(200);
    expect(p1.body.items.map((p: { body: string }) => p.body)).toEqual(['A2', 'A1']);
    const p2 = await gb.get(`/api/users/${a.id}/posts?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((p: { body: string }) => p.body)).toEqual(['A0']);
    expect(p2.body.nextCursor).toBeNull();
  });

  it('GET /users/:id/posts tôn trọng chặn và chính sách hồ sơ', async () => {
    const { a, b, ga, gb } = await two();
    await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'LIFE', body: 'A' } });
    await ga.patch('/api/me/settings').send({ profilePolicy: 'NOBODY' });
    expect((await gb.get(`/api/users/${a.id}/posts`)).status).toBe(403);
    expect((await ga.get(`/api/users/${a.id}/posts`)).status).toBe(200);
    await ga.patch('/api/me/settings').send({ profilePolicy: 'EVERYONE' });
    await ctx.prisma.block.create({ data: { blockerId: a.id, blockedId: b.id } });
    expect((await gb.get(`/api/users/${a.id}/posts`)).status).toBe(404);
  });
});
