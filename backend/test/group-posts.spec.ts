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
  /** `seen`: bản mà người duyệt đang nhìn; bỏ trống là bản mới nhất. */
  const act = async (g: string, who: Who, postId: string, what: 'approve' | 'reject' | 'pin', seen?: { topic: string; body: string }) => {
    const p = await ctx.prisma.post.findUniqueOrThrow({ where: { id: postId } });
    return as[who].post(`/api/groups/${g}/posts/${postId}/${what}`).send(seen ?? { topic: p.editTopic ?? p.topic, body: p.editBody ?? p.body });
  };
  const edit = (who: Who, postId: string, body: string, topic = 'LIFE') => as[who].patch(`/api/posts/${postId}`).send({ topic, body });
  const read = async (who: Who, postId: string) => (await as[who].get(`/api/posts/${postId}`)).body;
  const waitingOf = async (g: string) => (await as.leader.get(`/api/groups/${g}`)).body.pendingPosts as number;
  const notesOf = async (who: Who) =>
    (await ctx.prisma.notification.findMany({ where: { userId: ids[who] }, orderBy: { createdAt: 'asc' } })).map((n) => n.payload as { title: string; url: string });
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

  describe('sửa bài phải duyệt lại', () => {
    /** Bài của thành viên đã lên trong nhóm bật duyệt, chưa có thông báo nào. */
    async function live(extra: Record<string, unknown> = {}) {
      const g = await make({ approvePosts: true, ...extra });
      const id = (await post(g, 'member', 'Bản cũ')).body.id as string;
      expect((await act(g, 'leader', id, 'approve')).status).toBe(200);
      await ctx.prisma.notification.deleteMany();
      return { g, id };
    }

    it('chỉ bản sửa phải chờ: người viết và trưởng, phó thấy bản sửa, người khác không biết là có', async () => {
      const { g, id } = await live();
      expect(await read('member', id)).toMatchObject({ editNeedsApproval: true, pendingEdit: null });
      const res = await edit('member', id, 'Bản mới tinh', 'QA');
      expect(res.status).toBe(200);
      const pendingEdit = { topic: 'QA', body: 'Bản mới tinh' };
      expect(res.body).toMatchObject({ body: 'Bản cũ', topic: 'LIFE', editedAt: null, pending: false, canInteract: true, pendingEdit });
      expect(await read('deputy', id)).toMatchObject({ body: 'Bản cũ', pendingEdit, editNeedsApproval: false });

      await ctx.prisma.socialGroupMember.create({ data: { groupId: g, userId: ids.outsider } });
      const paths = [`/api/posts/${id}`, `/api/groups/${g}/posts`, `/api/groups/${g}/posts/pending`, '/api/feed', '/api/search/posts?q=ban'];
      for (const path of paths) {
        const seen = await as.outsider.get(path);
        expect(seen.status).toBe(200);
        expect(seen.text).not.toContain('Bản mới tinh');
        expect(seen.text).not.toContain('"pendingEdit":{');
      }
      for (const who of ['outsider', 'member', 'leader'] as const)
        expect((await as[who].get('/api/search/posts?q=tinh')).body.items).toEqual([]);
      expect((await as.outsider.post(`/api/posts/${id}/comments`).send({ body: 'Hay' })).status).toBe(201);
      expect(await bodies(g, 'member', '/pending')).toEqual([]);
    });

    it('trưởng, phó được báo một lần và có thêm một việc; sửa tiếp thì thay bản chờ', async () => {
      const { g, id } = await live();
      await edit('member', id, 'Sửa lần một');
      await edit('member', id, 'Sửa lần hai');
      expect(await waitingOf(g)).toBe(1);
      const note = { title: 'Bạn member sửa bài, chờ duyệt lại trong Nhóm Thử', url: `/groups/${g}?tab=manage` };
      for (const who of ['leader', 'deputy'] as const) expect(await notesOf(who)).toEqual([expect.objectContaining(note)]);
      const { items } = (await as.leader.get(`/api/groups/${g}/posts/pending`)).body;
      expect(items).toEqual([expect.objectContaining({ id, body: 'Bản cũ', pendingEdit: { topic: 'LIFE', body: 'Sửa lần hai' } })]);
    });

    it('duyệt: nội dung mới thay nội dung cũ, giữ bình luận, cảm xúc, ghim và giờ đăng', async () => {
      const { g, id } = await live();
      await as.deputy.post(`/api/posts/${id}/comments`).send({ body: 'Hay' });
      await as.deputy.post(`/api/posts/${id}/react`).send({ kind: 'LIKE' });
      await act(g, 'leader', id, 'pin');
      const before = await read('leader', id);
      const newer = (await post(g, 'deputy', 'Đăng sau')).body.id;
      await ctx.prisma.notification.deleteMany();
      await edit('member', id, 'Bản mới', 'QA');
      expect((await act(g, 'member', id, 'approve')).status).toBe(403);
      expect((await act(g, 'deputy', id, 'approve')).status).toBe(200);
      expect(await read('leader', id)).toEqual({ ...before, body: 'Bản mới', topic: 'QA', editedAt: expect.any(String) });
      expect((await as.leader.get(`/api/feed/new-count?after=${newer}`)).body.count).toBe(0);
      expect(await waitingOf(g)).toBe(0);
      expect(await notesOf('member')).toEqual([expect.objectContaining({ title: 'Bản sửa bài của bạn trong Nhóm Thử đã được duyệt', url: `/?post=${id}` })]);
      expect((await act(g, 'leader', id, 'approve')).status).toBe(409);
    });

    it('từ chối: chỉ bỏ bản sửa, bài cũ còn nguyên', async () => {
      const { g, id } = await live();
      const before = await read('member', id);
      await edit('member', id, 'Bản mới');
      expect((await act(g, 'leader', id, 'reject')).status).toBe(200);
      expect(await read('member', id)).toEqual(before);
      expect(await waitingOf(g)).toBe(0);
      expect(await notesOf('member')).toEqual([
        expect.objectContaining({ title: 'Bản sửa bài của bạn trong Nhóm Thử không được duyệt, bài cũ vẫn giữ nguyên', url: `/?post=${id}` }),
      ]);
    });

    it.each(['approve', 'reject'] as const)('%s đúng bản đang nhìn: nội dung đã đổi thì 409 và bản mới vẫn chờ', async (what) => {
      const { g, id } = await live();
      await edit('member', id, 'Bản một');
      const seen = { topic: 'LIFE', body: 'Bản một' };
      await edit('member', id, 'Bản hai');
      const first = (await post(g, 'member', 'Chờ lần đầu')).body.id;
      await edit('member', first, 'Chờ lần đầu, đã sửa');
      for (const [postId, old] of [[id, seen], [first, { topic: 'LIFE', body: 'Chờ lần đầu' }]] as const) {
        const res = await act(g, 'leader', postId, what, old);
        expect(res.status).toBe(409);
        expect(res.body.message).toBe('Bài vừa được sửa, hãy xem lại bản mới.');
      }
      expect(await waitingOf(g)).toBe(2);
      expect((await as.leader.post(`/api/groups/${g}/posts/${id}/${what}`)).status).toBe(422);
      expect(await bodies(g, 'outsider')).toEqual(['Bản cũ']);
    });

    it('sửa đúng lúc trưởng nhóm duyệt bài lần đầu: nội dung chưa ai xem không tự lên', async () => {
      const g = await make({ approvePosts: true });
      for (let i = 0; i < 8; i++) {
        const id = (await post(g, 'member', 'Bản đã xem')).body.id;
        await Promise.all([act(g, 'leader', id, 'approve', { topic: 'LIFE', body: 'Bản đã xem' }), edit('member', id, 'Bản lén')]);
        const p = await ctx.prisma.post.findUniqueOrThrow({ where: { id } });
        expect(p.pendingAt !== null || p.body === 'Bản đã xem').toBe(true);
      }
    });

    it('trưởng, phó sửa hoặc nhóm tắt duyệt thì lên ngay và thay luôn bản đang chờ', async () => {
      const { g, id } = await live();
      const own = (await post(g, 'deputy', 'Của phó')).body.id;
      expect((await edit('deputy', own, 'Của phó, đã sửa')).body).toMatchObject({ body: 'Của phó, đã sửa', editedAt: expect.any(String), pendingEdit: null, editNeedsApproval: false });
      await edit('member', id, 'Bản chờ');
      await as.leader.patch(`/api/groups/${g}`).send({ approvePosts: false });
      expect(await read('member', id)).toMatchObject({ body: 'Bản cũ', pendingEdit: { body: 'Bản chờ' }, editNeedsApproval: false });
      expect(await waitingOf(g)).toBe(1);
      expect((await edit('member', id, 'Bản chờ')).body).toMatchObject({ body: 'Bản chờ', editedAt: expect.any(String), pendingEdit: null });
      expect(await waitingOf(g)).toBe(0);
    });

    it('bài đang chờ lần đầu thì sửa thẳng vào bài, không báo thêm', async () => {
      const g = await make({ approvePosts: true });
      const id = (await post(g, 'member', 'Chờ nhé')).body.id;
      expect((await edit('member', id, 'Chờ nhé, đã sửa')).body).toMatchObject({ body: 'Chờ nhé, đã sửa', pending: true, pendingEdit: null, editNeedsApproval: false });
      expect(await waitingOf(g)).toBe(1);
      expect(await notesOf('leader')).toHaveLength(1);
    });

    it('không đổi gì thì không chờ, không báo, không ghi đã sửa; sửa về như bài đang đăng thì bỏ bản chờ', async () => {
      const { g, id } = await live();
      expect((await edit('member', id, ' Bản cũ ')).body).toMatchObject({ editedAt: null, pendingEdit: null });
      expect(await notesOf('leader')).toEqual([]);
      await edit('member', id, 'Bản mới');
      expect((await edit('member', id, 'Bản cũ')).body).toMatchObject({ body: 'Bản cũ', editedAt: null, pendingEdit: null });
      expect(await waitingOf(g)).toBe(0);
      const plain = (await as.member.post('/api/posts').send({ topic: 'LIFE', body: 'Bài thường' })).body.id;
      expect((await edit('member', plain, 'Bài thường')).body.editedAt).toBeNull();
    });

    it('tác giả đã rời: bản sửa gửi trước đó vẫn duyệt được, không báo', async () => {
      const { g, id } = await live();
      await edit('member', id, 'Bản mới');
      await as.member.delete(`/api/groups/${g}/join`).send({ status: 'ACTIVE' });
      expect((await act(g, 'leader', id, 'approve')).status).toBe(200);
      expect((await read('outsider', id)).body).toBe('Bản mới');
      expect(await notesOf('member')).toEqual([]);
    });

    it('bài bị xóa thì việc chờ giảm', async () => {
      const { g, id } = await live();
      await edit('member', id, 'Bản mới');
      expect(await waitingOf(g)).toBe(1);
      await as.member.delete(`/api/posts/${id}`);
      expect(await waitingOf(g)).toBe(0);
      expect((await act(g, 'leader', id, 'approve')).status).toBe(409);
    });
  });

  describe('sửa bài khi không còn trong nhóm', () => {
    const REFUSED = 'Bạn không còn là thành viên của nhóm nên không sửa được bài này.';
    const membership = (groupId: string) => ({ where: { groupId_userId: { groupId, userId: ids.member } } });

    it.each([
      ['đã rời', false, null],
      ['đã rời', true, null],
      ['bị cấm', false, 'BANNED'],
      ['bị cấm', true, 'BANNED'],
      ['đang xin vào lại', false, 'REQUESTED'],
    ] as const)('%s (duyệt bài: %s): không sửa được, vẫn xóa được bài của mình', async (_label, approvePosts, status) => {
      const g = await make();
      const id = (await post(g, 'member', 'Bài cũ')).body.id as string;
      await as.leader.patch(`/api/groups/${g}`).send({ approvePosts });
      if (status) await ctx.prisma.socialGroupMember.update({ ...membership(g), data: { status } });
      else await as.member.delete(`/api/groups/${g}/join`).send({ status: 'ACTIVE' });
      const res = await edit('member', id, 'Quảng cáo');
      expect(res.status).toBe(403);
      expect(res.body.message).toBe(REFUSED);
      expect(await read('member', id)).toMatchObject({ body: 'Bài cũ', pendingEdit: null, editNeedsApproval: false, canInteract: false });
      expect(await waitingOf(g)).toBe(0);
      expect((await as.member.delete(`/api/posts/${id}`)).status).toBe(200);
    });

    it('sửa đúng lúc đang bị cấm: chờ lệnh cấm xong rồi từ chối', async () => {
      const g = await make();
      const id = (await post(g, 'member', 'Bài cũ')).body.id as string;
      const editing = await ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT 1 FROM "SocialGroup" WHERE "id" = ${g} FOR UPDATE`;
        await tx.socialGroupMember.update({ ...membership(g), data: { status: 'BANNED' } });
        const sent = edit('member', id, 'Quảng cáo').then((r) => r.status);
        await new Promise((r) => setTimeout(r, 500));
        return { sent };
      });
      expect(await editing.sent).toBe(403);
      expect((await read('leader', id)).body).toBe('Bài cũ');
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
