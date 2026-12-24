import { COMMUNITY_KINDS, type CommunityKind, type CommunityPostDto } from '@utt/shared';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, whileLocked, type Ctx } from './helpers';

const NIL = '00000000-0000-4000-8000-000000000000';
const POSTS = '/api/community/posts';

type Agent = Awaited<ReturnType<typeof loginAs>>;
type Input = Record<string, unknown>;

const VALID: Record<CommunityKind, Input> = {
  STUDY_BUDDY: { body: 'Ôn thi' },
  TUTOR: { side: 'OFFER', body: 'Kèm tại nhà' },
  ROOM: { side: 'OFFER', title: 'Phòng khép kín', place: 'Cầu Giấy', price: 2_500_000, body: 'Có ban công' },
  ROOMMATE: { side: 'OFFER', title: 'Còn một chỗ', place: 'Cầu Giấy', price: 1_200_000, body: 'Nhà yên tĩnh' },
  LOST_FOUND: { side: 'SEEK', title: 'Mất ví', place: 'Căng tin', happenedOn: '2026-12-01', body: 'Màu nâu' },
  JOB: { side: 'OFFER', title: 'Tuyển phục vụ', body: 'Buổi tối' },
};

describe('đã xong, lưu và bài của tôi ở Cộng đồng', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let author: Agent;
  let viewer: Agent;
  let mod: Agent;
  let ids: { author: string; viewer: string };

  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.clock.set('2026-12-08T03:00:00Z');
    f = makeFactories(ctx.prisma);
    ids = {
      author: (await f.user({ email: 'a@demo.test' })).id,
      viewer: (await f.user({ email: 'b@demo.test' })).id,
    };
    await f.user({ email: 'mod@demo.test', role: 'MODERATOR' });
    author = await loginAs(ctx, 'a@demo.test');
    viewer = await loginAs(ctx, 'b@demo.test');
    mod = await loginAs(ctx, 'mod@demo.test');
  });

  const row = (id: string) => ctx.prisma.communityPost.findUniqueOrThrow({ where: { id } });
  /** Mỗi bài sau đăng muộn hơn bài trước một giây. */
  async function make(kind: CommunityKind = 'ROOM', change: Input = {}, agent = author): Promise<string> {
    ctx.clock.advance(1000);
    const res = await agent.post(POSTS).send({ kind, ...VALID[kind], ...change });
    expect([res.status, res.body.message]).toEqual([201, undefined]);
    return res.body.id;
  }
  /** Bài từ bản cũ, thiếu các ô mục Phòng trọ bắt buộc. */
  const legacy = async () =>
    (
      await ctx.prisma.communityPost.create({
        data: { authorId: ids.author, kind: 'ROOM', title: 'Cũ', body: 'x', search: 'cu x', createdAt: new Date(0) },
      })
    ).id;
  const get = (id: string, agent = viewer) => agent.get(`${POSTS}/${id}`);
  const done = (id: string, agent = author) => agent.post(`${POSTS}/${id}/done`);
  const reopen = (id: string, agent = author) => agent.post(`${POSTS}/${id}/reopen`);
  const contact = (id: string, agent = viewer) => agent.post(`${POSTS}/${id}/contact`);
  const save = (id: string, agent = viewer) => agent.post(`${POSTS}/${id}/save`);
  const unsave = (id: string, agent = viewer) => agent.delete(`${POSTS}/${id}/save`);
  const hide = (id: string, hiddenAt: Date | null = ctx.clock.now()) =>
    ctx.prisma.communityPost.update({ where: { id }, data: { hiddenAt } });
  const block = (blockerId: string, blockedId: string) => ctx.prisma.block.create({ data: { blockerId, blockedId } });
  const restrict = () =>
    ctx.prisma.restriction.create({
      data: { userId: ids.author, feature: 'POST', until: new Date('2099-01-01T00:00:00Z') },
    });
  async function items(path: string, agent = viewer): Promise<CommunityPostDto[]> {
    const res = await agent.get(path);
    expect([res.status, res.body.message]).toEqual([200, undefined]);
    return res.body.items;
  }
  const idsIn = async (path: string, agent = viewer) => (await items(path, agent)).map((p) => p.id);
  const ROOMS = `${POSTS}?kind=ROOM`;
  const SAVED = `${POSTS}/saved`;
  const MINE = `${POSTS}/mine`;
  /** Đi hết các trang, mỗi trang hai bài. */
  async function walk(path: string, agent: Agent): Promise<string[][]> {
    const pages: string[][] = [];
    let cursor: string | null = null;
    do {
      const res = await agent.get(path).query({ limit: 2, ...(cursor && { cursor }) });
      expect(res.status).toBe(200);
      pages.push(res.body.items.map((p: CommunityPostDto) => p.id));
      cursor = res.body.nextCursor;
    } while (cursor && pages.length < 10);
    return pages;
  }

  describe('đã xong', () => {
    it('rời danh sách và các môn đang có bài, mở bằng link vẫn được; bấm lần hai thì doneAt giữ nguyên', async () => {
      const { courseId } = await f.section({ lecturerId: ids.viewer });
      const id = await make('TUTOR', { courseId });
      const at = ctx.clock.now().toISOString();
      const first = await done(id);
      expect([first.status, first.body]).toEqual([200, expect.objectContaining({ id, doneAt: at, mine: true })]);
      expect(await idsIn(`${POSTS}?kind=TUTOR`)).toEqual([]);
      expect(await items('/api/community/courses?kind=TUTOR')).toEqual([]);
      expect((await get(id)).body.doneAt).toBe(at);
      ctx.clock.advance(60_000);
      const second = await done(id);
      expect([second.status, second.body.doneAt]).toEqual([200, at]);
    });

    it('liên hệ → 409; tự liên hệ bài của mình vẫn 422; mở lại thì liên hệ được', async () => {
      const id = await make();
      await done(id);
      const res = await contact(id);
      expect([res.status, res.body.message]).toEqual([409, 'Bài này đã xong.']);
      expect(await ctx.prisma.conversation.count()).toBe(0);
      expect((await contact(id, author)).status).toBe(422);
      await reopen(id);
      expect((await contact(id)).status).toBe(200);
    });

    it('mở lại: giữ giờ đăng, về đúng chỗ cũ; mở lại bài đang mở thì không đổi gì', async () => {
      const list = [await make(), await make(), await make()].reverse();
      const before = (await get(list[1], author)).body;
      await done(list[1]);
      expect(await idsIn(ROOMS)).toEqual([list[0], list[2]]);
      ctx.clock.advance(60_000);
      for (let i = 0; i < 2; i++) {
        const res = await reopen(list[1]);
        expect([res.status, res.body]).toEqual([200, before]);
      }
      expect(await idsIn(ROOMS)).toEqual(list);
    });

    it('bị hạn chế đăng bài: đánh dấu xong được, mở lại → 403 dù bài đang mở hay đã xong', async () => {
      const id = await make();
      await restrict();
      expect((await reopen(id)).status).toBe(403);
      expect((await done(id)).status).toBe(200);
      expect((await reopen(id)).status).toBe(403);
      expect((await row(id)).doneAt).not.toBeNull();
    });

    it('người khác, kể cả kiểm duyệt viên → 403; bài ẩn, bài không có, mã sai dạng → 404', async () => {
      const id = await make();
      for (const agent of [viewer, mod]) {
        expect((await done(id, agent)).status).toBe(403);
        expect((await reopen(id, agent)).status).toBe(403);
      }
      expect((await row(id)).doneAt).toBeNull();
      await hide(id);
      for (const bad of [id, NIL, 'abc', '%00']) {
        expect([bad, (await done(bad)).status]).toEqual([bad, 404]);
        expect([bad, (await reopen(bad)).status]).toEqual([bad, 404]);
      }
    });

    it('bài đã xong vẫn sửa được, doneAt giữ nguyên', async () => {
      const id = await make();
      const { doneAt } = (await done(id)).body;
      ctx.clock.advance(60_000);
      const res = await author.patch(`${POSTS}/${id}`).send({ title: 'Phòng mới' });
      expect([res.status, res.body]).toEqual([200, expect.objectContaining({ title: 'Phòng mới', doneAt })]);
      expect(await idsIn(ROOMS)).toEqual([]);
    });

    it('bài cũ thiếu ô vẫn đánh dấu xong, mở lại, lưu được', async () => {
      const id = await legacy();
      expect((await done(id)).status).toBe(200);
      expect((await reopen(id)).body.doneAt).toBeNull();
      expect((await save(id)).status).toBe(200);
      expect(await idsIn(SAVED)).toEqual([id]);
    });

    it('đánh dấu xong đúng lúc bài bị ẩn → 404, không ghi doneAt', async () => {
      const id = await make();
      const [status] = await whileLocked(
        ctx.prisma,
        'CommunityPost',
        id,
        [() => done(id).then((r) => r.status)],
        (tx) => tx.communityPost.update({ where: { id }, data: { hiddenAt: ctx.clock.now() } }),
      );
      expect(status).toBe(404);
      expect((await row(id)).doneAt).toBeNull();
    });

    it('mở lại đúng lúc bài bị ẩn → 404, vẫn là đã xong', async () => {
      const id = await make();
      await done(id);
      const [status] = await whileLocked(
        ctx.prisma,
        'CommunityPost',
        id,
        [() => reopen(id).then((r) => r.status)],
        (tx) => tx.communityPost.update({ where: { id }, data: { hiddenAt: ctx.clock.now() } }),
      );
      expect(status).toBe(404);
      expect((await row(id)).doneAt).not.toBeNull();
    });

    it.each(['xong trước', 'sửa trước'])('đánh dấu xong và sửa cùng lúc (%s): còn cả hai', async (order) => {
      const id = await make();
      const starts = [
        () => done(id).then((r) => r.status),
        () =>
          author
            .patch(`${POSTS}/${id}`)
            .send({ title: 'Phòng mới' })
            .then((r) => r.status),
      ];
      if (order === 'sửa trước') starts.reverse();
      expect(await whileLocked(ctx.prisma, 'CommunityPost', id, starts)).toEqual([200, 200]);
      expect(await row(id)).toMatchObject({ title: 'Phòng mới', doneAt: ctx.clock.now() });
    });
  });

  describe('lưu', () => {
    const rows = () => ctx.prisma.communitySave.findMany();

    it('lưu hai lần, rồi hai lần cùng lúc: đều 200, một dòng, giờ lưu theo đồng hồ của ứng dụng', async () => {
      const id = await make();
      const first = ctx.clock.now();
      expect([(await save(id)).body, (await save(id)).status]).toEqual([{ saved: true }, 200]);
      ctx.clock.advance(60_000);
      await save(id);
      expect(await rows()).toMatchObject([{ userId: ids.viewer, postId: id, createdAt: first }]);
      const other = await make();
      const saveOther = () => save(other).then((r) => r.status);
      expect(await whileLocked(ctx.prisma, 'CommunityPost', other, [saveOther, saveOther])).toEqual([200, 200]);
      expect(await rows()).toHaveLength(2);
    });

    it('bài đã xong lưu được; bài của mình → 422; bài ẩn, chặn nhau, không có → 404', async () => {
      const id = await make();
      expect((await save(id, author)).status).toBe(422);
      await done(id);
      expect((await save(id)).status).toBe(200);
      const other = await make();
      for (const [a, b] of [
        [ids.author, ids.viewer],
        [ids.viewer, ids.author],
      ]) {
        await block(a, b);
        expect((await save(other)).status).toBe(404);
        await ctx.prisma.block.deleteMany();
      }
      await hide(other);
      for (const bad of [other, NIL, 'abc']) expect([bad, (await save(bad)).status]).toEqual([bad, 404]);
      expect(await rows()).toHaveLength(1);
    });

    it('bỏ lưu luôn 200: chưa lưu, bài ẩn, chặn nhau, không có; chỉ bỏ của mình', async () => {
      const [hidden, blocked, kept] = [await make(), await make(), await make()];
      for (const id of [hidden, blocked, kept]) await save(id);
      await save(kept, mod);
      await hide(hidden);
      const unsaveOk = async (id: string) => {
        const res = await unsave(id);
        expect([res.status, res.body]).toEqual([200, { saved: false }]);
      };
      await unsaveOk(hidden);
      await block(ids.author, ids.viewer);
      await unsaveOk(blocked);
      for (const id of [kept, kept, NIL]) await unsaveOk(id);
      expect(await rows()).toMatchObject([{ postId: kept }]);
      expect(await idsIn(SAVED, mod)).toEqual([kept]);
      expect((await unsave('abc')).status).toBe(404);
    });

    it('cờ saved đúng ở danh sách, chi tiết, Đã lưu; mỗi trang chỉ hỏi một lần', async () => {
      const [plain, saved] = [await make(), await make()];
      await save(saved);
      const flags = async (path: string, agent = viewer) => (await items(path, agent)).map((p) => [p.id, p.saved]);
      const asked = jest.spyOn(ctx.prisma.communitySave, 'findMany');
      expect(await flags(ROOMS)).toEqual([
        [saved, true],
        [plain, false],
      ]);
      expect(asked).toHaveBeenCalledTimes(1);
      asked.mockRestore();
      expect(await flags(SAVED)).toEqual([[saved, true]]);
      expect((await get(saved)).body.saved).toBe(true);
      expect((await get(plain)).body.saved).toBe(false);
      expect((await get(saved, mod)).body.saved).toBe(false);
      await unsave(saved);
      expect((await get(saved)).body.saved).toBe(false);
    });

    it('tác giả không biết có người lưu: không cờ, không ô lạ, không thông báo', async () => {
      const id = await make();
      const before = (await get(id, author)).body;
      await save(id);
      await save(id, mod);
      expect((await get(id, author)).body).toEqual(before);
      expect(await items(MINE, author)).toEqual([before]);
      expect(await items(ROOMS, author)).toEqual([before]);
      const edited = (await author.patch(`${POSTS}/${id}`).send({ title: 'Phòng mới' })).body;
      expect(Object.keys(edited)).toEqual(Object.keys(before));
      expect(edited.saved).toBe(false);
      expect(await ctx.prisma.notification.count({ where: { userId: ids.author } })).toBe(0);
    });

    it('bài bị ẩn hay chặn nhau thì biến khỏi Đã lưu; bỏ ẩn, bỏ chặn thì hiện lại', async () => {
      const id = await make();
      await save(id);
      await hide(id);
      expect(await idsIn(SAVED)).toEqual([]);
      await hide(id, null);
      expect(await idsIn(SAVED)).toEqual([id]);
      await block(ids.viewer, ids.author);
      expect(await idsIn(SAVED)).toEqual([]);
      await ctx.prisma.block.deleteMany();
      expect(await idsIn(SAVED)).toEqual([id]);
    });
  });

  describe('Đã lưu và Bài của tôi', () => {
    it('gom đủ sáu mục, có cả bài đã xong; Đã lưu xếp theo lúc lưu, Bài của tôi theo giờ đăng', async () => {
      const made: string[] = [];
      for (const kind of COMMUNITY_KINDS) made.push(await make(kind));
      await make('ROOM', {}, viewer);
      await done(made[1]);
      const order = [2, 0, 5, 1, 4, 3].map((i) => made[i]);
      for (const id of order) {
        ctx.clock.advance(1000);
        await save(id);
      }
      expect(await idsIn(SAVED)).toEqual([...order].reverse());
      expect(await idsIn(MINE, author)).toEqual([...made].reverse());
      expect(await idsIn(SAVED, author)).toEqual([]);
      expect((await items(MINE, author)).map((p) => p.doneAt !== null)).toEqual([
        false,
        false,
        false,
        false,
        true,
        false,
      ]);
    });

    it('đi hết các trang không lặp, không sót, kể cả khi đăng và lưu cùng lúc', async () => {
      const made: string[] = [];
      for (let i = 0; i < 5; i++) made.push((await author.post(POSTS).send({ kind: 'JOB', ...VALID.JOB })).body.id);
      for (const id of made) await save(id);
      for (const [path, agent] of [
        [SAVED, viewer],
        [MINE, author],
      ] as const) {
        const pages = await walk(path, agent);
        expect(pages.map((p) => p.length)).toEqual([2, 2, 1]);
        expect(pages.flat().sort()).toEqual([...made].sort());
      }
    });

    it('bài bị xóa hay ẩn thì hết trong Bài của tôi', async () => {
      const [removed, hidden, kept] = [await make(), await make(), await make()];
      expect((await author.delete(`${POSTS}/${removed}`)).status).toBe(200);
      await hide(hidden);
      expect(await idsIn(MINE, author)).toEqual([kept]);
    });

    it('mine, saved không bị hiểu là mã bài; con trỏ hỏng → 422; chưa đăng nhập → 401', async () => {
      for (const path of [MINE, SAVED]) {
        expect((await viewer.get(path)).body).toEqual({ items: [], nextCursor: null });
        for (const query of ['cursor=abc', 'cursor=a&cursor=b', 'cursor=%00'])
          expect([query, (await viewer.get(`${path}?${query}`)).status]).toEqual([query, 422]);
        expect((await ctx.http().get(path)).status).toBe(401);
      }
    });
  });
});
