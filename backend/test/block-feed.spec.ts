import { toSearch } from '@utt/shared';
import { Prisma } from '../src/generated/prisma/client';
import type { GroupRole, GroupVisibility } from '../src/generated/prisma/client';
import { notBlockedSql, notBlockedWith } from '../src/models/block.model';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const NIL = '00000000-0000-4000-8000-000000000000';
const WORD = 'chuồn chuồn';

type Agent = ReturnType<Ctx['http']>;
type Who = 'an' | 'binh' | 'chi' | 'mod';
type Item = { id: string };
interface Seen {
  postId: string;
  imageId: string;
  commentId: string;
}

/** Hai người chặn nhau thì không thấy bài, ảnh, bình luận của nhau ở bảng tin và hội nhóm, dù ai là người chặn. */
describe('chặn nhau: bảng tin và hội nhóm', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let as: Record<Who, Agent>;
  let ids: Record<Who, string>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ids = {
      an: (await f.user({ email: 'sv1@demo.test', name: 'Lê An' })).id,
      binh: (await f.user({ email: 'sv2@demo.test', name: 'Trần Bình' })).id,
      chi: (await f.user({ email: 'sv3@demo.test', name: 'Phạm Chi' })).id,
      mod: (await f.user({ email: 'mod@demo.test', name: 'Kiểm Duyệt', role: 'MODERATOR' })).id,
    };
    as = {
      an: await loginAs(ctx, 'sv1@demo.test'),
      binh: await loginAs(ctx, 'sv2@demo.test'),
      chi: await loginAs(ctx, 'sv3@demo.test'),
      mod: await loginAs(ctx, 'mod@demo.test'),
    };
  });

  // ---------- dựng dữ liệu ----------

  const block = async (from: Who, to: Who) =>
    expect((await as[from].post('/api/blocks').send({ userId: ids[to] })).status).toBeLessThan(300);
  const unblock = async (from: Who, to: Who) =>
    expect((await as[from].delete(`/api/blocks/${ids[to]}`)).status).toBeLessThan(300);

  /** Giờ tăng dần: bài và bình luận viết sau luôn đứng sau, dù máy chạy nhanh đến đâu. */
  let tick = 0;
  const nextTime = () => new Date(Date.UTC(2026, 11, 1) + ++tick * 1000);

  /** Một bài có ảnh và một bình luận của chính người viết. */
  async function write(who: Who, data: Partial<Prisma.PostUncheckedCreateInput> = {}): Promise<Seen> {
    const post = await ctx.prisma.post.create({
      data: { authorId: ids[who], topic: 'LIFE', body: `Bài ${WORD} của ${who}`, createdAt: nextTime(), ...data },
    });
    const image = await as[who].post('/api/uploads').attach('file', PNG, 'a.png');
    const imageId = image.body.id as string;
    await ctx.prisma.attachment.update({ where: { id: imageId }, data: { postId: post.id } });
    return { postId: post.id, imageId, commentId: await say(who, post.id) };
  }

  const say = async (who: Who, postId: string): Promise<string> =>
    (
      await ctx.prisma.comment.create({
        data: { postId, authorId: ids[who], body: `Lời của ${who}`, createdAt: nextTime() },
      })
    ).id;

  async function makeGroup(roles: Partial<Record<Who, GroupRole>>, visibility: GroupVisibility = 'PRIVATE') {
    const name = 'Nhóm Chung';
    const members = Object.entries(roles).map(([who, role]) => ({
      userId: ids[who as Who],
      role,
      status: 'ACTIVE' as const,
      createdAt: nextTime(),
    }));
    const data = { name, nameSearch: toSearch(name), visibility, members: { create: members } };
    return (await ctx.prisma.socialGroup.create({ data })).id;
  }

  // ---------- những gì một người thấy ----------

  const items = async (agent: Agent, url: string): Promise<Item[]> => {
    const res = await agent.get(url);
    expect(res.status).toBe(200);
    return res.body.items;
  };
  const listed = async (agent: Agent, url: string) => (await items(agent, url)).map((i) => i.id);
  const searchUrl = `/api/search/posts?q=${encodeURIComponent(WORD)}`;

  /** Bảng tin, số bài mới, tìm kiếm. */
  const wide = async (who: Who) => ({
    feed: (await listed(as[who], '/api/feed')).sort(),
    count: (await as[who].get('/api/feed/new-count')).body.count as number,
    search: (await listed(as[who], searchUrl)).sort(),
  });
  const only = (...posts: Seen[]) => {
    const list = posts.map((p) => p.postId).sort();
    return { feed: list, count: list.length, search: list };
  };

  /** Mọi đường đi thẳng tới một bài, ảnh và bình luận của nó: trả nguyên mã và nội dung lỗi. */
  async function direct(who: Who, s: Seen) {
    const agent = as[who];
    const report = (targetType: string, targetId: string) =>
      agent.post('/api/reports').send({ targetType, targetId, reason: 'Xem lại' });
    const got = {
      post: await agent.get(`/api/posts/${s.postId}`),
      comments: await agent.get(`/api/posts/${s.postId}/comments`),
      image: await agent.get(`/api/attachments/${s.imageId}/content`),
      imageUrl: await agent.get(`/api/attachments/${s.imageId}/url`),
      comment: await agent.post(`/api/posts/${s.postId}/comments`).send({ body: 'Chào' }),
      react: await agent.post(`/api/posts/${s.postId}/react`).send({ kind: 'LIKE' }),
      unreact: await agent.delete(`/api/posts/${s.postId}/react`),
      edit: await agent.patch(`/api/posts/${s.postId}`).send({ body: 'Sửa' }),
      remove: await agent.delete(`/api/posts/${s.postId}`),
      reportPost: await report('POST', s.postId),
      reportComment: await report('COMMENT', s.commentId),
    };
    return Object.fromEntries(Object.entries(got).map(([k, r]) => [k, { status: r.status, body: r.body as unknown }]));
  }
  const statuses = (d: Awaited<ReturnType<typeof direct>>) =>
    Object.fromEntries(Object.entries(d).map(([k, r]) => [k, r.status]));

  /** Không mở được, và lời báo giống hệt bài chưa từng có: người bị chặn không suy ra được gì. */
  async function expectGone(who: Who, s: Seen) {
    const got = await direct(who, s);
    expect(new Set(Object.values(statuses(got)))).toEqual(new Set([404]));
    expect(got).toEqual(await direct(who, { postId: NIL, imageId: NIL, commentId: NIL }));
  }
  const OPEN = {
    post: 200,
    comments: 200,
    image: 200,
    imageUrl: 200,
    comment: 201,
    react: 200,
    unreact: 200,
    edit: 403,
    remove: 403,
    reportPost: 201,
    reportComment: 201,
  };

  /** Bình luận nhận được qua mọi trang; số ghi trên bài phải khớp. */
  async function commentsOf(who: Who, postId: string, limit = 20): Promise<string[]> {
    const all: string[] = [];
    let cursor = '';
    do {
      const res = await as[who].get(`/api/posts/${postId}/comments?limit=${limit}${cursor && `&cursor=${cursor}`}`);
      expect(res.status).toBe(200);
      all.push(...res.body.items.map((c: Item) => c.id));
      cursor = res.body.nextCursor ? encodeURIComponent(res.body.nextCursor) : '';
    } while (cursor);
    expect((await as[who].get(`/api/posts/${postId}`)).body.commentCount).toBe(all.length);
    return all;
  }

  // ---------- kiểm thử ----------

  describe.each<[Who, Who]>([
    ['an', 'binh'],
    ['binh', 'an'],
  ])('%s chặn %s', (blocker, blocked) => {
    it('bài thường: không có trong danh sách, không mở được bằng đường nào; bỏ chặn thì hiện lại', async () => {
      const mine = await write('an');
      const theirs = await write('binh');
      const under = [await say('chi', theirs.postId), await say('an', theirs.postId)];
      await block(blocker, blocked);

      expect(await wide('an')).toEqual(only(mine));
      expect(await wide('binh')).toEqual(only(theirs));
      expect(await wide('chi')).toEqual(only(mine, theirs));
      await expectGone('an', theirs);
      await expectGone('binh', mine);
      // Bình luận của người khác, và của chính mình, dưới bài không mở được nữa.
      for (const commentId of under) await expectGone('an', { ...theirs, commentId });
      expect(statuses(await direct('chi', theirs))).toEqual(OPEN);

      await unblock(blocker, blocked);
      expect(await wide('an')).toEqual(only(mine, theirs));
      expect(await wide('binh')).toEqual(only(mine, theirs));
      expect(statuses(await direct('an', theirs))).toEqual(OPEN);
    });

    it('dưới bài của người thứ ba: mỗi người thiếu đúng bình luận của người kia, số đếm khớp qua các trang', async () => {
      const { postId, commentId } = await write('chi');
      const said: Record<'an' | 'binh', string[]> = { an: [], binh: [] };
      for (let i = 0; i < 7; i++) for (const who of ['an', 'binh'] as const) said[who].push(await say(who, postId));
      await as.binh.post(`/api/posts/${postId}/react`).send({ kind: 'LIKE' });
      await block(blocker, blocked);

      expect(await commentsOf('an', postId, 3)).toEqual([commentId, ...said.an]);
      expect(await commentsOf('binh', postId, 3)).toEqual([commentId, ...said.binh]);
      expect(await commentsOf('chi', postId, 3)).toHaveLength(15);
      const feed = await as.an.get('/api/feed');
      expect(feed.body.items[0]).toMatchObject({ commentCount: 8, reactionCount: 1, topReactions: ['LIKE'] });

      const report = (targetId: string) =>
        as.an.post('/api/reports').send({ targetType: 'COMMENT', targetId, reason: 'Xem lại' });
      const [hidden, missing, seen] = [await report(said.binh[0]), await report(NIL), await report(commentId)];
      expect([hidden.status, seen.status]).toEqual([404, 201]);
      expect(hidden.body).toEqual(missing.body);

      await unblock(blocker, blocked);
      expect(await commentsOf('an', postId, 3)).toHaveLength(15);
    });

    it('hai thành viên cùng nhóm: bài, ảnh, thành viên không có nhau; tổng số thành viên giữ nguyên', async () => {
      const groupId = await makeGroup({ chi: 'LEADER', an: 'MEMBER', binh: 'MEMBER' });
      const mine = await write('an', { groupId });
      const theirs = await write('binh', { groupId });
      const inGroup = async (who: Who) => ({
        posts: (await listed(as[who], `/api/groups/${groupId}/posts`)).sort(),
        images: (await listed(as[who], `/api/groups/${groupId}/images`)).sort(),
        members: ((await items(as[who], `/api/groups/${groupId}/members`)) as unknown as { user: { name: string } }[])
          .map((m) => m.user.name)
          .sort(),
        total: (await as[who].get(`/api/groups/${groupId}`)).body.memberCount as number,
      });
      const everything = {
        posts: [mine.postId, theirs.postId].sort(),
        images: [mine.imageId, theirs.imageId].sort(),
        members: ['Lê An', 'Phạm Chi', 'Trần Bình'],
        total: 3,
      };
      expect(await inGroup('an')).toEqual(everything);
      await block(blocker, blocked);

      expect(await inGroup('an')).toEqual({
        posts: [mine.postId],
        images: [mine.imageId],
        members: ['Lê An', 'Phạm Chi'],
        total: 3,
      });
      expect(await inGroup('binh')).toEqual({
        posts: [theirs.postId],
        images: [theirs.imageId],
        members: ['Phạm Chi', 'Trần Bình'],
        total: 3,
      });
      expect(await inGroup('chi')).toEqual(everything);
      expect(await wide('an')).toEqual(only(mine));
      await expectGone('an', theirs);
      await expectGone('binh', mine);

      await unblock(blocker, blocked);
      expect(await inGroup('an')).toEqual(everything);
    });

    it('bài ghim trong nhóm chung: vẫn thấy và mở được cả ảnh, nhưng bình luận theo quy tắc; bỏ ghim thì mất', async () => {
      const groupId = await makeGroup({ chi: 'LEADER', an: 'MEMBER', binh: 'MEMBER' });
      const rules = await write('binh', { groupId });
      const fromChi = await say('chi', rules.postId);
      await block(blocker, blocked);
      const pin = `/api/groups/${groupId}/posts/${rules.postId}/pin`;
      expect((await as.chi.post(pin)).status).toBeLessThan(300);

      expect(await listed(as.an, `/api/groups/${groupId}/posts/pinned`)).toEqual([rules.postId]);
      expect(await listed(as.an, `/api/groups/${groupId}/images`)).toEqual([rules.imageId]);
      expect(await commentsOf('an', rules.postId)).toEqual([fromChi]);
      expect(await wide('an')).toEqual(only());
      const got = statuses(await direct('an', rules));
      expect(got).toEqual({ ...OPEN, reportComment: 404 });
      await expectGone('mod', rules); // ghim không mở bài của nhóm kín cho người ngoài

      expect((await as.chi.delete(pin)).status).toBeLessThan(300);
      expect(await listed(as.an, `/api/groups/${groupId}/posts/pinned`)).toEqual([]);
      expect(await listed(as.an, `/api/groups/${groupId}/images`)).toEqual([]);
      await expectGone('an', rules);
    });

    it('người quản lý nhóm vẫn thấy và làm được mọi việc trong nhóm mình; thành viên kia thì không thấy họ', async () => {
      const groupId = await makeGroup({ an: 'DEPUTY', binh: 'MEMBER', chi: 'LEADER' });
      await ctx.prisma.socialGroup.update({ where: { id: groupId }, data: { approvePosts: true } });
      const theirs = await write('binh', { groupId });
      const mine = await write('an', { groupId });
      const waiting = await write('binh', { groupId, pendingAt: new Date(), body: 'Chờ duyệt' });
      const shared = await write('chi', { groupId });
      const fromBinh = await say('binh', shared.postId);
      await block(blocker, blocked);

      const url = `/api/groups/${groupId}`;
      expect(await listed(as.an, `${url}/posts`)).toEqual([shared.postId, mine.postId, theirs.postId]);
      expect(await listed(as.an, `${url}/images`)).toContain(theirs.imageId);
      expect(await items(as.an, `${url}/members`)).toHaveLength(3);
      expect(await commentsOf('an', shared.postId)).toEqual([shared.commentId, fromBinh]);
      expect(await commentsOf('an', theirs.postId)).toEqual([theirs.commentId]);
      expect(await wide('an')).toEqual(only(mine, shared));
      expect(await listed(as.an, `${url}/posts/pending`)).toEqual([waiting.postId]);
      expect((await as.an.get(`/api/attachments/${theirs.imageId}/content`)).status).toBe(200);
      const report = { targetType: 'COMMENT', targetId: fromBinh, reason: 'Xem lại' };
      expect((await as.an.post('/api/reports').send(report)).status).toBe(201);

      const text = { topic: 'LIFE', body: 'Chờ duyệt' };
      const approve = await as.an.post(`${url}/posts/${waiting.postId}/approve`).send(text);
      expect(approve.status).toBeLessThan(300);
      expect((await as.an.post(`${url}/posts/${theirs.postId}/pin`)).status).toBeLessThan(300);
      expect((await as.an.delete(`${url}/posts/${theirs.postId}/pin`)).status).toBeLessThan(300);

      expect(await listed(as.binh, `${url}/posts`)).toEqual([waiting.postId, shared.postId, theirs.postId]);
      expect(await items(as.binh, `${url}/members`)).toHaveLength(2);
      await expectGone('binh', mine);

      // Người viết vẫn sửa được bài của mình, bản sửa vẫn tới tay người quản lý đang chặn nhau với họ.
      expect((await as.binh.patch(`/api/posts/${theirs.postId}`).send({ body: 'Bản mới' })).status).toBe(200);
      expect(await listed(as.an, `${url}/posts/pending`)).toEqual([theirs.postId]);
      expect((await as.an.delete(`/api/posts/${theirs.postId}`)).status).toBe(200);
      expect((await as.binh.delete(`/api/posts/${waiting.postId}`)).status).toBe(200);
    });

    it('quản lý nhóm này không được thêm quyền gì ở nhóm khác hay ở bài thường', async () => {
      await makeGroup({ an: 'LEADER', binh: 'MEMBER' });
      const other = await makeGroup({ chi: 'LEADER', an: 'MEMBER', binh: 'MEMBER' });
      const inOther = await write('binh', { groupId: other });
      const plain = await write('binh');
      const shared = await write('chi', { groupId: other });
      await say('binh', shared.postId);
      await block(blocker, blocked);

      expect(await listed(as.an, `/api/groups/${other}/posts`)).toEqual([shared.postId]);
      expect(await listed(as.an, `/api/groups/${other}/images`)).toEqual([shared.imageId]);
      expect(await items(as.an, `/api/groups/${other}/members`)).toHaveLength(2);
      expect(await commentsOf('an', shared.postId)).toEqual([shared.commentId]);
      await expectGone('an', inOther);
      await expectGone('an', plain);
    });

    it('bài của trang: vẫn hiện nhưng không lộ người đăng', async () => {
      const page = await ctx.prisma.page.create({ data: { name: 'CLB Cờ Vua', kind: 'CLUB' } });
      await ctx.prisma.pageAdmin.create({ data: { pageId: page.id, userId: ids.binh } });
      const created = await as.binh.post(`/api/pages/${page.id}/posts`).send({ topic: 'LIFE', body: `Bài ${WORD}` });
      expect(created.body).toMatchObject({ authorHidden: false, author: { id: ids.binh } });
      const postId = created.body.id as string;
      await say('binh', postId);
      await block(blocker, blocked);

      const answers = [
        await as.an.get('/api/feed'),
        await as.an.get(searchUrl),
        await as.an.get(`/api/pages/${page.id}/posts`),
        await as.an.get(`/api/posts/${postId}`),
        await as.an.get(`/api/posts/${postId}/comments`),
        await as.an.post('/api/reports').send({ targetType: 'POST', targetId: postId, reason: 'Xem lại' }),
      ];
      for (const res of answers) {
        expect(res.status).toBeLessThan(300);
        expect(res.text).not.toContain(ids.binh);
        expect(res.text).not.toContain('Trần Bình');
      }
      for (const post of [...answers.slice(0, 3).map((r) => r.body.items[0]), answers[3].body])
        expect(post).toMatchObject({
          id: postId,
          authorHidden: true,
          author: { id: page.id, name: 'CLB Cờ Vua', avatarUrl: null },
          commentCount: 0,
        });
      expect((await as.an.get('/api/feed/new-count')).body.count).toBe(1);
      expect((await as.chi.get(`/api/posts/${postId}`)).body).toMatchObject({
        authorHidden: false,
        author: { id: ids.binh, name: 'Trần Bình' },
      });
      expect((await as.binh.get(`/api/posts/${postId}`)).body.authorHidden).toBe(false);
    });

    it('phân trang bảng tin: các trang đủ bài, không trùng, không sót', async () => {
      const authors: Who[] = ['chi', 'binh', 'an', 'binh', 'chi'];
      const rows = await ctx.prisma.post.createManyAndReturn({
        data: Array.from({ length: 25 }, (_, i) => ({
          authorId: ids[authors[i % 5]],
          topic: 'LIFE',
          body: `${WORD} ${i}`,
          createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)),
        })),
      });
      await block(blocker, blocked);
      const expected = rows
        .filter((r) => r.authorId !== ids.binh)
        .map((r) => r.id)
        .reverse();
      for (const base of ['/api/feed?', `${searchUrl}&`]) {
        const pages: string[][] = [];
        let cursor = '';
        do {
          const res = await as.an.get(`${base}limit=4${cursor && `&cursor=${cursor}`}`);
          pages.push(res.body.items.map((p: Item) => p.id));
          cursor = res.body.nextCursor ? encodeURIComponent(res.body.nextCursor) : '';
        } while (cursor);
        expect(pages.map((p) => p.length)).toEqual([4, 4, 4, 3]);
        expect(pages.flat()).toEqual(expected);
      }
    });
  });

  it('chặn đúng người cuối trang thành viên rồi tải tiếp: không sót ai', async () => {
    const groupId = await makeGroup({ an: 'MEMBER', chi: 'LEADER', binh: 'MEMBER', mod: 'MEMBER' });
    const url = `/api/groups/${groupId}/members?limit=2`;
    const names = (res: { body: { items: { user: { name: string } }[] } }) => res.body.items.map((m) => m.user.name);
    const first = await as.mod.get(url);
    expect(names(first)).toEqual(['Phạm Chi', 'Lê An']);
    await block('mod', 'an');
    const next = await as.mod.get(`${url}&cursor=${first.body.nextCursor}`);
    expect(names(next)).toEqual(['Trần Bình', 'Kiểm Duyệt']);
  });

  it('kiểm duyệt viên theo cùng quy tắc khi lướt, nhưng xử lý qua báo cáo vẫn được', async () => {
    const s = await write('an');
    await block('an', 'mod');
    await expectGone('mod', s);
    const report = await as.chi.post('/api/reports').send({ targetType: 'POST', targetId: s.postId, reason: 'Xấu' });
    const open = await as.mod.get('/api/moderation/reports');
    expect(open.body.items[0].target).toMatchObject({ authorId: ids.an, summary: expect.stringContaining(WORD) });
    expect((await as.mod.post(`/api/moderation/reports/${report.body.id}/hide`).send({})).status).toBeLessThan(300);
    expect((await as.chi.get(`/api/posts/${s.postId}`)).status).toBe(404);
  });

  it('điều kiện viết bằng Prisma và bằng SQL cho cùng kết quả với mọi người xem', async () => {
    const extra = [await f.user(), await f.user(), await f.user()].map((u) => u.id);
    const everyone = [...Object.values(ids), ...extra];
    const [a, b, c, d] = extra.concat(ids.an);
    await ctx.prisma.block.createMany({
      data: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
        { blockerId: a, blockedId: c },
        { blockerId: d, blockedId: a },
        { blockerId: b, blockedId: d },
      ],
    });
    const seen: Record<string, number> = {};
    for (const viewer of everyone) {
      const byPrisma = await ctx.prisma.user.findMany({ where: notBlockedWith(viewer), select: { id: true } });
      const bySql = await ctx.prisma.$queryRaw<Item[]>`
        SELECT u."id" FROM "User" u WHERE ${notBlockedSql(viewer, Prisma.sql`u."id"`)}`;
      expect(bySql.map((r) => r.id).sort()).toEqual(byPrisma.map((r) => r.id).sort());
      seen[viewer] = bySql.length;
    }
    expect([a, b, c, d, ids.chi].map((id) => everyone.length - seen[id])).toEqual([3, 2, 1, 2, 0]);
  });

  it('bảng tin và tìm kiếm cho cùng một tập bài khi người xem ở trong mọi nhóm', async () => {
    const page = await ctx.prisma.page.create({ data: { name: 'Khoa', kind: 'CLUB' } });
    const groupId = await makeGroup({ an: 'LEADER', binh: 'MEMBER', chi: 'MEMBER' });
    const shapes = [{}, { pageId: page.id }, { groupId }, { groupId, pinnedAt: new Date() }];
    const hidden = [{ hiddenAt: new Date() }, { groupId, pendingAt: new Date() }];
    await ctx.prisma.post.createMany({
      data: (['an', 'binh', 'chi'] as const).flatMap((who) =>
        [...shapes, ...hidden].map((s) => ({ authorId: ids[who], topic: 'LIFE', body: WORD, ...s })),
      ),
    });
    await block('an', 'binh');
    for (const [who, size] of [
      ['an', 9],
      ['binh', 9],
      ['chi', 12],
    ] as const) {
      const { feed, search, count } = await wide(who);
      expect(feed).toHaveLength(size);
      expect(search).toEqual(feed);
      expect(count).toBe(size);
    }
  });
});
