import { PostsService } from '../src/services/feed/posts.service';
import { ReportTargetsService } from '../src/services/moderation/report-targets.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const JPEG = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), Buffer.alloc(32, 1)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const NIL = '00000000-0000-4000-8000-000000000000';

type Agent = ReturnType<Ctx['http']>;

describe('feed: bảng tin', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let posts: PostsService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    posts = ctx.app.get(PostsService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  async function people() {
    const sv1 = await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' });
    const sv2 = await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' });
    const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test', name: 'Mod' });
    return { sv1, sv2, mod };
  }

  const seedPosts = (authorId: string, n: number, topic = 'STUDY', base = new Date('2026-12-01T00:00:00Z')) =>
    Promise.all(
      Array.from({ length: n }, (_, i) =>
        ctx.prisma.post.create({ data: { authorId, topic, body: `Bài ${i}`, createdAt: new Date(base.getTime() + i * 1000) } }),
      ),
    );

  async function uploadImage(agent: Agent, buf = PNG, name = 'a.png') {
    const res = await agent.post('/api/uploads').attach('file', buf, name);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  it('có bài mới giữa hai lần tải: trang 2 không lặp, không sót', async () => {
    const { sv1 } = await people();
    const rows = await seedPosts(sv1.id, 5); // Bài 0 cũ nhất ... Bài 4 mới nhất
    const first = await posts.listFeed(sv1.id, { limit: 2 });
    expect(first.items.map((p) => p.body)).toEqual(['Bài 4', 'Bài 3']);
    expect(first.nextCursor).toEqual(expect.any(String));

    // Bài mới xen vào sau lần tải đầu.
    await ctx.prisma.post.create({ data: { authorId: sv1.id, topic: 'LIFE', body: 'Bài mới', createdAt: new Date('2026-12-05T00:00:00Z') } });

    const second = await posts.listFeed(sv1.id, { limit: 2, cursor: first.nextCursor! });
    expect(second.items.map((p) => p.body)).toEqual(['Bài 2', 'Bài 1']);
    const third = await posts.listFeed(sv1.id, { limit: 2, cursor: second.nextCursor! });
    expect(third.items.map((p) => p.body)).toEqual(['Bài 0']);
    expect(third.nextCursor).toBeNull();
    const all = [...first.items, ...second.items, ...third.items].map((p) => p.id);
    expect(new Set(all).size).toBe(rows.length);
  });

  it('hai bài cùng createdAt vẫn phân trang đúng theo id', async () => {
    const { sv1 } = await people();
    const at = new Date('2026-12-02T00:00:00Z');
    const rows = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => ctx.prisma.post.create({ data: { authorId: sv1.id, topic: 'QA', body: `Cùng giờ ${i}`, createdAt: at } })),
    );
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard++) {
      const page = await posts.listFeed(sv1.id, { limit: 2, cursor });
      seen.push(...page.items.map((p) => p.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual(rows.map((r) => r.id).sort().reverse());
  });

  it('cursor là base64url của createdAt|id; cursor hỏng → 422', async () => {
    const { sv1 } = await people();
    await seedPosts(sv1.id, 3);
    const page = await posts.listFeed(sv1.id, { limit: 1 });
    const decoded = Buffer.from(page.nextCursor!, 'base64url').toString('utf8');
    expect(decoded).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\|[0-9a-f-]{36}$/);
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const bad = await agent.get('/api/feed?cursor=khong-phai-cursor');
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION');
  });

  it('giới hạn mặc định 20, tối đa 50; lọc theo chủ đề và khoa; ẩn bài hiddenAt', async () => {
    const { sv1 } = await people();
    await seedPosts(sv1.id, 60, 'STUDY');
    const agent = await loginAs(ctx, 'sv1@demo.test');
    expect((await agent.get('/api/feed')).body.items).toHaveLength(20);
    expect((await agent.get('/api/feed?limit=500')).body.items).toHaveLength(50);

    await resetDb(ctx.prisma);
    const { sv1: a } = await people();
    const dept = await ctx.prisma.department.create({ data: { code: 'CNTT', name: 'Công nghệ thông tin' } });
    await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'LIFE', body: 'đời sống', departmentId: dept.id } });
    await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'QA', body: 'hỏi đáp' } });
    await ctx.prisma.post.create({ data: { authorId: a.id, topic: 'QA', body: 'đã ẩn', hiddenAt: new Date() } });
    const ag = await loginAs(ctx, 'sv1@demo.test');
    expect((await ag.get('/api/feed?topic=QA')).body.items.map((p: { body: string }) => p.body)).toEqual(['hỏi đáp']);
    expect((await ag.get(`/api/feed?departmentId=${dept.id}`)).body.items.map((p: { body: string }) => p.body)).toEqual(['đời sống']);
    expect((await ag.get('/api/feed')).body.items).toHaveLength(2);
    expect((await ag.get('/api/feed?topic=SAI')).status).toBe(422);
  });

  it('thả cảm xúc hai lần → reactionCount 1; bỏ thích → 0', async () => {
    const { sv1, sv2 } = await people();
    const [post] = await seedPosts(sv1.id, 1);
    const a2 = await loginAs(ctx, 'sv2@demo.test');
    const r1 = await a2.post(`/api/posts/${post.id}/react`);
    const r2 = await a2.post(`/api/posts/${post.id}/react`);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r2.body).toEqual({ reactionCount: 1, reactedByMe: true, myReaction: 'LIKE', topReactions: ['LIKE'] });
    const mine = (await posts.listFeed(sv2.id, {})).items[0];
    expect(mine.reactionCount).toBe(1);
    expect(mine.reactedByMe).toBe(true);
    expect((await posts.listFeed(sv1.id, {})).items[0].reactedByMe).toBe(false);
    const un = await a2.delete(`/api/posts/${post.id}/react`);
    expect(un.body).toEqual({ reactionCount: 0, reactedByMe: false, myReaction: null, topReactions: [] });
    expect((await a2.delete(`/api/posts/${post.id}/react`)).status).toBe(200);
    expect((await a2.post(`/api/posts/${NIL}/react`)).status).toBe(404);
  });

  it('đăng bài: topic sai, nội dung rỗng hoặc quá dài → 422; nội dung được cắt khoảng trắng', async () => {
    await people();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const bad = await agent.post('/api/posts').send({ topic: 'XYZ', body: 'nội dung' });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION');
    expect((await agent.post('/api/posts').send({ topic: 'STUDY', body: '   ' })).status).toBe(422);
    expect((await agent.post('/api/posts').send({ topic: 'STUDY', body: 'a'.repeat(5001) })).status).toBe(422);
    expect((await agent.post('/api/posts').send({ body: 'thiếu chủ đề' })).status).toBe(422);
    const ok = await agent.post('/api/posts').send({ topic: 'STUDY', body: `  ${'a'.repeat(5000)}  ` });
    expect(ok.status).toBe(201);
    expect(ok.body.body).toHaveLength(5000);
    const script = await agent.post('/api/posts').send({ topic: 'QA', body: '<script>alert(1)</script>' });
    expect(script.body.body).toBe('<script>alert(1)</script>');
    expect(script.body.author).toEqual(expect.objectContaining({ name: 'Sinh Viên Một', role: 'STUDENT' }));
    // khoa không tồn tại → 422
    expect((await agent.post('/api/posts').send({ topic: 'STUDY', body: 'x', departmentId: NIL })).status).toBe(422);
  });

  it('pageId bị từ chối 403 khi chưa là quản trị trang', async () => {
    await people();
    const agent = await loginAs(ctx, 'sv1@demo.test');
    const res = await agent.post('/api/posts').send({ topic: 'STUDY', body: 'x', pageId: NIL });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ code: 'FORBIDDEN', message: 'Chỉ quản trị trang mới đăng bài cho trang' });
  });

  it('ảnh bài đăng: tối đa 4, chỉ png/jpeg, chỉ ảnh của chính mình và chưa dùng; mọi người dùng ACTIVE xem được, ẩn bài → 404', async () => {
    await people();
    const a1 = await loginAs(ctx, 'sv1@demo.test');
    const a2 = await loginAs(ctx, 'sv2@demo.test');

    const png = await uploadImage(a1);
    const jpg = await uploadImage(a1, JPEG, 'b.jpg');
    const pdf = await uploadImage(a1, PDF, 'c.pdf');
    const theirs = await uploadImage(a2);

    const notImage = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'x', imageIds: [pdf] });
    expect(notImage.status).toBe(422);
    const foreign = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'x', imageIds: [theirs] });
    expect(foreign.status).toBe(422);
    const many = await Promise.all([1, 2, 3].map(() => uploadImage(a1)));
    const tooMany = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'x', imageIds: [png, jpg, ...many] });
    expect(tooMany.status).toBe(422);
    expect(await ctx.prisma.post.count()).toBe(0);

    const ok = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'có ảnh', imageIds: [png, jpg] });
    expect(ok.status).toBe(201);
    expect(ok.body.images).toEqual([
      { id: png, url: `/api/attachments/${png}/content`, width: 1, height: 1 },
      // JPEG giả chỉ có phần đầu: không đọc được kích thước nhưng vẫn đăng được.
      { id: jpg, url: `/api/attachments/${jpg}/content`, width: null, height: null },
    ]);
    const reuse = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'dùng lại', imageIds: [png] });
    expect(reuse.status).toBe(422);

    const listed = await a2.get('/api/feed');
    expect(listed.body.items[0].images).toHaveLength(2);
    const view = await a2.get(`/api/attachments/${png}/content`);
    expect(view.status).toBe(200);
    expect(view.headers['content-type']).toContain('image/png');
    expect(view.headers['content-disposition']).toMatch(/^inline;/);

    expect((await a1.delete(`/api/posts/${ok.body.id}`)).status).toBe(200);
    expect((await a2.get(`/api/attachments/${png}/content`)).status).toBe(404);
    expect((await a1.get(`/api/attachments/${png}/content`)).status).toBe(404);
  });

  it('trình duyệt chỉ được giữ ảnh của bài viết; ảnh chưa đăng vẫn no-store', async () => {
    await people();
    const a1 = await loginAs(ctx, 'sv1@demo.test');
    const png = await uploadImage(a1);
    const draft = await a1.get(`/api/attachments/${png}/content`);
    expect(draft.headers['cache-control']).toBe('private, no-store');

    const post = await a1.post('/api/posts').send({ topic: 'STUDY', body: 'có ảnh', imageIds: [png] });
    const view = await a1.get(`/api/attachments/${png}/content`);
    expect(view.headers['cache-control']).toBe('private, max-age=86400, immutable');
    expect(view.headers.vary).toContain('Cookie');

    await a1.delete(`/api/posts/${post.body.id}`);
    const gone = await a1.get(`/api/attachments/${png}/content`);
    expect(gone.status).toBe(404);
    expect(gone.headers['cache-control'] ?? '').not.toContain('max-age');
  });

  it('đếm bài mới hơn bài đang ở đầu danh sách', async () => {
    const { sv1 } = await people();
    const rows = await seedPosts(sv1.id, 4); // Bài 0 cũ nhất ... Bài 3 mới nhất
    const agent = await loginAs(ctx, 'sv2@demo.test');
    const count = async (query = '') => (await agent.get(`/api/feed/new-count${query}`)).body;

    expect(await count(`?after=${rows[3].id}`)).toEqual({ count: 0 });
    expect(await count(`?after=${rows[1].id}`)).toEqual({ count: 2 });
    // Bảng tin đang trống, hoặc bài làm mốc không còn trong CSDL: mọi bài đều là mới.
    expect(await count()).toEqual({ count: 4 });
    expect(await count(`?after=${NIL}`)).toEqual({ count: 4 });

    const event = await ctx.prisma.post.create({ data: { authorId: sv1.id, topic: 'EVENT', body: 'sự kiện' } });
    expect(await count(`?after=${rows[3].id}`)).toEqual({ count: 1 });
    expect(await count(`?after=${rows[3].id}&topic=STUDY`)).toEqual({ count: 0 });
    expect(await count(`?after=${rows[3].id}&topic=EVENT`)).toEqual({ count: 1 });

    // Bài đã ẩn không được đếm, nhưng vẫn làm mốc được.
    await ctx.prisma.post.updateMany({ where: { id: { in: [event.id, rows[1].id] } }, data: { hiddenAt: new Date() } });
    expect(await count(`?after=${rows[3].id}`)).toEqual({ count: 0 });
    expect(await count(`?after=${rows[1].id}`)).toEqual({ count: 2 });

    expect((await agent.get('/api/feed/new-count?topic=SAI')).status).toBe(422);
    expect((await ctx.http().get('/api/feed/new-count')).status).toBe(401);
  });

  it('đếm bài mới: cùng createdAt thì xét theo id; đếm tối đa 100', async () => {
    const { sv1 } = await people();
    const at = new Date('2026-12-02T00:00:00Z');
    await ctx.prisma.post.createMany({
      data: Array.from({ length: 3 }, (_, i) => ({ authorId: sv1.id, topic: 'QA', body: `Cùng giờ ${i}`, createdAt: at })),
    });
    const listed = (await posts.listFeed(sv1.id, {})).items;
    expect(await posts.countNewPosts(sv1.id, { after: listed[1].id })).toEqual({ count: 1 });

    await ctx.prisma.post.createMany({
      data: Array.from({ length: 120 }, (_, i) => ({ authorId: sv1.id, topic: 'QA', body: `Mới ${i}` })),
    });
    expect(await posts.countNewPosts(sv1.id, { after: listed[0].id })).toEqual({ count: 100 });
  });

  it('ẩn bài: chỉ MODERATOR/ADMIN; tác giả tự xóa bài mình; người khác → 403', async () => {
    const { sv1, sv2, mod } = await people();
    const [p1, p2, p3] = await seedPosts(sv1.id, 3);
    const hidePost = (actorId: string, postId: string) => ctx.app.get(ReportTargetsService).of('POST').hide!(actorId, postId);
    await expect(hidePost(sv2.id, p1.id)).rejects.toMatchObject({ status: 403 });
    await expect(hidePost(mod.id, NIL)).rejects.toMatchObject({ status: 404 });
    await hidePost(mod.id, p1.id);
    expect((await ctx.prisma.post.findUniqueOrThrow({ where: { id: p1.id } })).hiddenAt).not.toBeNull();
    expect((await posts.listFeed(sv2.id, {})).items.map((p) => p.id)).not.toContain(p1.id);

    const a2 = await loginAs(ctx, 'sv2@demo.test');
    expect((await a2.delete(`/api/posts/${p2.id}`)).status).toBe(403);
    const a1 = await loginAs(ctx, 'sv1@demo.test');
    expect((await a1.delete(`/api/posts/${p2.id}`)).status).toBe(200);
    expect((await a1.delete(`/api/posts/${p2.id}`)).status).toBe(404);
    const am = await loginAs(ctx, 'mod@demo.test');
    expect((await am.delete(`/api/posts/${p3.id}`)).status).toBe(200);
    expect((await a2.post(`/api/posts/${p2.id}/react`)).status).toBe(404);
  });

  it('bình luận: phân trang tăng dần theo cursor, 1–2000 ký tự, bài ẩn → 404, commentCount cập nhật', async () => {
    const { sv1 } = await people();
    const [post] = await seedPosts(sv1.id, 1);
    const a2 = await loginAs(ctx, 'sv2@demo.test');
    expect((await a2.post(`/api/posts/${post.id}/comments`).send({ body: '  ' })).status).toBe(422);
    expect((await a2.post(`/api/posts/${post.id}/comments`).send({ body: 'a'.repeat(2001) })).status).toBe(422);
    for (let i = 1; i <= 3; i++) {
      const res = await a2.post(`/api/posts/${post.id}/comments`).send({ body: ` bình luận ${i} ` });
      expect(res.status).toBe(201);
      expect(res.body.body).toBe(`bình luận ${i}`);
      expect(res.body.author.name).toBe('Sinh Viên Hai');
    }
    const p1 = await a2.get(`/api/posts/${post.id}/comments?limit=2`);
    expect(p1.body.items.map((c: { body: string }) => c.body)).toEqual(['bình luận 1', 'bình luận 2']);
    const p2 = await a2.get(`/api/posts/${post.id}/comments?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((c: { body: string }) => c.body)).toEqual(['bình luận 3']);
    expect(p2.body.nextCursor).toBeNull();
    expect((await a2.get('/api/feed')).body.items[0].commentCount).toBe(3);

    await ctx.prisma.post.update({ where: { id: post.id }, data: { hiddenAt: new Date() } });
    expect((await a2.get(`/api/posts/${post.id}/comments`)).status).toBe(404);
    expect((await a2.post(`/api/posts/${post.id}/comments`).send({ body: 'x' })).status).toBe(404);
  });

  it('chưa đăng nhập → 401', async () => {
    expect((await ctx.http().get('/api/feed')).status).toBe(401);
  });
});
