import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
type Agent = ReturnType<Ctx['http']>;
const PEOPLE = ['leader', 'deputy', 'member', 'outsider'] as const;
type Who = (typeof PEOPLE)[number];

describe('hội nhóm: bài viết và báo cáo', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  const as = {} as Record<Who | 'mod', Agent>;
  const ids = {} as Record<Who, string>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    for (const [i, who] of PEOPLE.entries()) {
      const email = `sv${i + 1}@demo.test`;
      ids[who] = (await f.user({ email, name: `Bạn ${who}` })).id;
      as[who] = await loginAs(ctx, email);
    }
    await f.user({ email: 'mod@demo.test', role: 'MODERATOR' });
    as.mod = await loginAs(ctx, 'mod@demo.test');
  });

  async function make(body: Record<string, unknown> = {}) {
    const res = await as.leader.post('/api/groups').send({ name: 'Nhóm Thử', visibility: 'PUBLIC', ...body });
    const groupId = res.body.id as string;
    await ctx.prisma.socialGroupMember.createMany({
      data: [
        { groupId, userId: ids.deputy, role: 'DEPUTY', status: 'ACTIVE' },
        { groupId, userId: ids.member, role: 'MEMBER', status: 'ACTIVE' },
      ],
    });
    return groupId;
  }
  const post = (g: string, who: Who, body = 'Bài trong nhóm', extra = {}) =>
    as[who].post(`/api/groups/${g}/posts`).send({ topic: 'LIFE', body, ...extra });
  const bodies = async (g: string, who: Who, path = '') =>
    ((await as[who].get(`/api/groups/${g}/posts${path}`)).body.items as { body: string }[]).map((p) => p.body);
  const act = (g: string, who: Who, postId: string, what: 'approve' | 'reject' | 'pin') =>
    as[who].post(`/api/groups/${g}/posts/${postId}/${what}`);
  const typesOf = async (who: Who) => (await ctx.prisma.notification.findMany({ where: { userId: ids[who] } })).map((n) => n.type);

  it('thành viên đăng bài kèm ảnh; người ngoài không đăng được', async () => {
    const g = await make();
    const imageId = (await as.member.post('/api/uploads').attach('file', PNG, 'a.png')).body.id;
    const res = await post(g, 'member', 'Có ảnh', { imageIds: [imageId] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ group: { id: g }, pending: false, images: [{ id: imageId }] });
    expect((await post(g, 'outsider')).status).toBe(403);
    expect(await bodies(g, 'outsider')).toEqual(['Có ảnh']);
    expect((await as.deputy.get('/api/feed')).body.items).toHaveLength(1);
    const images = await as.outsider.get(`/api/groups/${g}/images`);
    expect(images.body.items).toEqual([expect.objectContaining({ id: imageId, postId: res.body.id, width: 1, height: 1 })]);
  });

  it('nhóm riêng tư: người ngoài không xem được bài, ảnh, bài ghim, bài chờ', async () => {
    const g = await make({ visibility: 'PRIVATE' });
    await post(g, 'member');
    for (const path of ['posts', 'posts/pinned', 'posts/pending', 'images'])
      expect((await as.outsider.get(`/api/groups/${g}/${path}`)).status).toBe(403);
  });

  it('người đang bị hạn chế đăng bài thì không đăng được trong nhóm', async () => {
    const g = await make();
    await ctx.prisma.restriction.create({ data: { userId: ids.member, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 86_400_000) } });
    expect((await post(g, 'member')).status).toBe(403);
  });

  describe('duyệt bài', () => {
    it('bài thành viên thường chờ duyệt, bài phó nhóm lên ngay; trưởng và phó nhóm được báo', async () => {
      const g = await make({ approvePosts: true });
      expect((await post(g, 'deputy', 'Của phó')).body.pending).toBe(false);
      expect((await post(g, 'member', 'Chờ nhé')).body.pending).toBe(true);
      expect(await bodies(g, 'leader')).toEqual(['Của phó']);
      expect(await bodies(g, 'leader', '/pending')).toEqual(['Chờ nhé']);
      expect(await bodies(g, 'member', '/pending')).toEqual(['Chờ nhé']);
      expect((await as.leader.get(`/api/groups/${g}`)).body.pendingPosts).toBe(1);
      expect(await typesOf('leader')).toEqual(['group.post_pending']);
      expect(await typesOf('deputy')).toEqual(['group.post_pending']);
    });

    it('thành viên thường chỉ thấy bài chờ của chính mình', async () => {
      const g = await make({ approvePosts: true });
      await ctx.prisma.socialGroupMember.create({ data: { groupId: g, userId: ids.outsider } });
      await post(g, 'member', 'Của tôi');
      expect(await bodies(g, 'outsider', '/pending')).toEqual([]);
    });

    it('duyệt: bài lên với giờ duyệt nên được đếm là bài mới; tác giả được báo; duyệt lần hai báo lỗi', async () => {
      const g = await make({ approvePosts: true });
      const waiting = (await post(g, 'member', 'Chờ nhé')).body.id;
      const newer = (await post(g, 'deputy', 'Đăng sau')).body.id;
      expect((await act(g, 'member', waiting, 'approve')).status).toBe(403);
      expect((await act(g, 'deputy', waiting, 'approve')).status).toBe(200);
      expect(await bodies(g, 'leader')).toEqual(['Chờ nhé', 'Đăng sau']);
      expect((await as.leader.get(`/api/feed/new-count?after=${newer}`)).body.count).toBe(1);
      expect(await typesOf('member')).toEqual(['group.post_approved']);
      expect((await act(g, 'leader', waiting, 'approve')).status).toBe(409);
      expect((await act(g, 'leader', waiting, 'reject')).status).toBe(409);
    });

    it('từ chối: bài mất, tác giả được báo', async () => {
      const g = await make({ approvePosts: true });
      const waiting = (await post(g, 'member')).body.id;
      expect((await act(g, 'leader', waiting, 'reject')).status).toBe(200);
      expect(await bodies(g, 'member', '/pending')).toEqual([]);
      expect((await as.member.get(`/api/posts/${waiting}`)).status).toBe(404);
      expect(await typesOf('member')).toEqual(['group.post_rejected']);
    });

    it('tắt duyệt bài thì bài đang chờ vẫn chờ', async () => {
      const g = await make({ approvePosts: true });
      await post(g, 'member', 'Chờ nhé');
      await as.leader.patch(`/api/groups/${g}`).send({ approvePosts: false });
      expect(await bodies(g, 'leader')).toEqual([]);
      expect(await bodies(g, 'leader', '/pending')).toEqual(['Chờ nhé']);
    });

    it('không duyệt được bài của nhóm khác', async () => {
      const g = await make({ approvePosts: true });
      const other = (await as.outsider.post('/api/groups').send({ name: 'Nhóm khác', visibility: 'PUBLIC' })).body.id;
      const waiting = (await post(g, 'member')).body.id;
      expect((await act(other, 'outsider', waiting, 'approve')).status).toBe(409);
      expect((await act(other, 'outsider', waiting, 'pin')).status).toBe(404);
    });
  });

  describe('ghim', () => {
    it('trưởng, phó nhóm ghim và bỏ ghim; bài ghim không lặp ở danh sách thường', async () => {
      const g = await make();
      const id = (await post(g, 'member', 'Nội quy')).body.id;
      await post(g, 'member', 'Bài khác');
      expect((await act(g, 'member', id, 'pin')).status).toBe(403);
      expect((await act(g, 'deputy', id, 'pin')).status).toBe(200);
      expect(await bodies(g, 'outsider', '/pinned')).toEqual(['Nội quy']);
      expect(await bodies(g, 'outsider')).toEqual(['Bài khác']);
      expect((await as.leader.delete(`/api/groups/${g}/posts/${id}/pin`)).status).toBe(200);
      expect(await bodies(g, 'leader')).toEqual(['Bài khác', 'Nội quy']);
    });

    it('tối đa 3 bài, kể cả khi bấm cùng lúc; xóa một bài thì còn chỗ', async () => {
      const g = await make();
      const made: string[] = [];
      for (let i = 0; i < 4; i++) made.push((await post(g, 'member', `Bài ${i}`)).body.id);
      const codes = (await Promise.all(made.map((id) => act(g, 'leader', id, 'pin')))).map((r) => r.status);
      expect(codes.sort()).toEqual([200, 200, 200, 409]);
      const pinned = (await as.leader.get(`/api/groups/${g}/posts/pinned`)).body.items as { id: string }[];
      expect(pinned).toHaveLength(3);
      expect((await act(g, 'leader', pinned[0].id, 'pin')).status).toBe(200); // ghim lại bài đã ghim: không sao
      await as.leader.delete(`/api/posts/${pinned[0].id}`);
      const rest = made.find((id) => !pinned.some((p) => p.id === id))!;
      expect((await act(g, 'leader', rest, 'pin')).status).toBe(200);
    });

    it('bài đang chờ duyệt thì chưa ghim được', async () => {
      const g = await make({ approvePosts: true });
      expect((await act(g, 'leader', (await post(g, 'member')).body.id, 'pin')).status).toBe(409);
    });
  });

  it('phó nhóm xóa được bài của thành viên trong nhóm mình, không xóa được bài ngoài nhóm', async () => {
    const g = await make();
    const inGroup = (await post(g, 'member')).body.id;
    const outside = (await as.member.post('/api/posts').send({ topic: 'LIFE', body: 'Bài thường' })).body.id;
    expect((await as.deputy.delete(`/api/posts/${inGroup}`)).status).toBe(200);
    expect((await as.deputy.delete(`/api/posts/${outside}`)).status).toBe(403);
  });

  describe('báo cáo cả nhóm', () => {
    const report = (g: string, who: Who) => as[who].post('/api/reports').send({ targetType: 'GROUP', targetId: g, reason: 'Nhóm rác' });

    it('ẩn nhóm: cả trưởng nhóm cũng không mở được nhóm và bài; bỏ ẩn thì trở lại', async () => {
      const g = await make();
      const postId = (await post(g, 'member')).body.id;
      const r = await report(g, 'outsider');
      expect(r.status).toBe(201);
      const open = (await as.mod.get('/api/moderation/reports')).body.items[0];
      expect(open.target).toMatchObject({ summary: 'Nhóm Thử', authorId: ids.leader });
      expect((await as.mod.post(`/api/moderation/reports/${r.body.id}/hide`).send({})).status).toBeLessThan(300);
      const paths = [`/api/groups/${g}`, `/api/groups/${g}/posts`, `/api/groups/${g}/members`, `/api/posts/${postId}`];
      for (const path of paths) expect((await as.leader.get(path)).status).toBe(404);
      expect((await as.leader.get('/api/groups/mine')).body.items).toEqual([]);
      expect((await as.leader.delete(`/api/groups/${g}`).send({ name: 'Nhóm Thử' })).status).toBe(404);
      expect((await as.mod.post(`/api/moderation/reports/${r.body.id}/unhide`).send({})).status).toBeLessThan(300);
      for (const path of paths) expect((await as.leader.get(path)).status).toBe(200);
    });

    it('không báo cáo được nhóm ẩn mà mình không biết', async () => {
      expect((await report(await make({ visibility: 'SECRET' }), 'outsider')).status).toBe(404);
    });
  });
});
