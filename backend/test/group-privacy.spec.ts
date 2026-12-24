import type { GroupVisibility } from '../src/generated/prisma/client';
import { toSearch } from '@utt/shared';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

type Agent = ReturnType<Ctx['http']>;

/** Ai xem được bài trong hội nhóm, ở mọi đường có thể đọc được bài. */
describe('hội nhóm: quyền xem bài', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let as: Record<'leader' | 'author' | 'outsider' | 'mod', Agent>;
  let ids: Record<'leader' | 'author' | 'outsider' | 'mod', string>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ids = {
      leader: (await f.user({ email: 'sv1@demo.test', name: 'Trưởng Nhóm' })).id,
      author: (await f.user({ email: 'sv2@demo.test', name: 'Người Viết' })).id,
      outsider: (await f.user({ email: 'sv3@demo.test', name: 'Người Ngoài' })).id,
      mod: (await f.user({ email: 'mod@demo.test', name: 'Kiểm Duyệt', role: 'MODERATOR' })).id,
    };
    as = {
      leader: await loginAs(ctx, 'sv1@demo.test'),
      author: await loginAs(ctx, 'sv2@demo.test'),
      outsider: await loginAs(ctx, 'sv3@demo.test'),
      mod: await loginAs(ctx, 'mod@demo.test'),
    };
  });

  /** Nhóm có trưởng nhóm và một thành viên đã viết một bài có ảnh và một bình luận. */
  async function scene(visibility: GroupVisibility, post: { pendingAt?: Date } = {}) {
    const name = 'Nhóm Kín Tiếng';
    const group = await ctx.prisma.socialGroup.create({
      data: {
        name,
        nameSearch: toSearch(name),
        visibility,
        members: {
          create: [
            { userId: ids.leader, role: 'LEADER', status: 'ACTIVE' },
            { userId: ids.author, role: 'MEMBER', status: 'ACTIVE' },
          ],
        },
      },
    });
    const row = await ctx.prisma.post.create({
      data: { authorId: ids.author, groupId: group.id, topic: 'LIFE', body: 'Chuyện riêng trong nhóm', ...post },
    });
    const up = await as.author.post('/api/uploads').attach('file', PNG, 'a.png');
    const imageId = up.body.id as string;
    await ctx.prisma.attachment.update({ where: { id: imageId }, data: { postId: row.id } });
    const comment = await ctx.prisma.comment.create({ data: { postId: row.id, authorId: ids.leader, body: 'Bình luận riêng' } });
    return { groupId: group.id, postId: row.id, imageId, commentId: comment.id };
  }

  const leave = (groupId: string, userId: string) =>
    ctx.prisma.socialGroupMember.delete({ where: { groupId_userId: { groupId, userId } } });

  /** Danh sách nào có bài này, và mỗi đường đi thẳng trả mã gì. */
  async function reach(agent: Agent, s: Awaited<ReturnType<typeof scene>>) {
    const q = encodeURIComponent('chuyện riêng');
    const [feed, count, search, profile] = await Promise.all([
      agent.get('/api/feed'),
      agent.get('/api/feed/new-count'),
      agent.get(`/api/search/posts?q=${q}`),
      agent.get(`/api/users/${ids.author}/posts`),
    ]);
    const has = (res: { body: { items: { id: string }[] } }) => res.body.items.some((p) => p.id === s.postId);
    const status = async (req: PromiseLike<{ status: number }>) => (await req).status;
    return {
      lists: { feed: has(feed), count: count.body.count as number, search: has(search), profile: has(profile) },
      direct: {
        post: await status(agent.get(`/api/posts/${s.postId}`)),
        comments: await status(agent.get(`/api/posts/${s.postId}/comments`)),
        image: await status(agent.get(`/api/attachments/${s.imageId}/content`)),
        imageUrl: await status(agent.get(`/api/attachments/${s.imageId}/url`)),
        comment: await status(agent.post(`/api/posts/${s.postId}/comments`).send({ body: 'Chào' })),
        react: await status(agent.post(`/api/posts/${s.postId}/react`).send({ kind: 'LIKE' })),
        unreact: await status(agent.delete(`/api/posts/${s.postId}/react`)),
        reportPost: await status(agent.post('/api/reports').send({ targetType: 'POST', targetId: s.postId, reason: 'x' })),
        reportComment: await status(agent.post('/api/reports').send({ targetType: 'COMMENT', targetId: s.commentId, reason: 'x' })),
      },
    };
  }
  const NOTHING = { feed: false, count: 0, search: false, profile: false };
  const all404 = {
    post: 404, comments: 404, image: 404, imageUrl: 404, comment: 404, react: 404, unreact: 404, reportPost: 404, reportComment: 404,
  };

  describe.each<GroupVisibility>(['PRIVATE', 'SECRET'])('nhóm %s', (visibility) => {
    it.each(['outsider', 'mod'] as const)('%s không đọc được bằng bất kỳ đường nào', async (who) => {
      const s = await scene(visibility);
      expect(await reach(as[who], s)).toEqual({ lists: NOTHING, direct: all404 });
    });

    it('người đang xin vào, được mời hay bị cấm cũng như người ngoài', async () => {
      const s = await scene(visibility);
      for (const status of ['REQUESTED', 'INVITED', 'BANNED'] as const) {
        await ctx.prisma.socialGroupMember.upsert({
          where: { groupId_userId: { groupId: s.groupId, userId: ids.outsider } },
          update: { status },
          create: { groupId: s.groupId, userId: ids.outsider, status },
        });
        expect(await reach(as.outsider, s)).toEqual({ lists: NOTHING, direct: all404 });
      }
    });

    it('thành viên đọc được; bài có tên nhóm; trang cá nhân không hiện bài trong nhóm', async () => {
      const s = await scene(visibility);
      const got = await reach(as.leader, s);
      expect(got.lists).toEqual({ feed: true, count: 1, search: true, profile: false });
      expect(got.direct).toMatchObject({ post: 200, comments: 200, image: 200, comment: 201, react: 200 });
      const post = (await as.leader.get(`/api/posts/${s.postId}`)).body;
      expect(post).toMatchObject({ group: { id: s.groupId, name: 'Nhóm Kín Tiếng', visibility }, pending: false, canModerate: true });
    });

    it('rời nhóm là hết xem được, nhưng vẫn xóa được bài của chính mình', async () => {
      const s = await scene(visibility);
      await leave(s.groupId, ids.author);
      expect(await reach(as.author, s)).toEqual({ lists: NOTHING, direct: all404 });
      expect((await as.author.patch(`/api/posts/${s.postId}`).send({ body: 'Sửa' })).status).toBe(404);
      expect((await as.author.delete(`/api/posts/${s.postId}`)).status).toBe(200);
      expect((await as.leader.get(`/api/posts/${s.postId}`)).status).toBe(404);
    });

    it('ảnh không được lưu lại trong trình duyệt', async () => {
      const s = await scene(visibility);
      const res = await as.leader.get(`/api/attachments/${s.imageId}/content`);
      expect(res.headers['cache-control']).toBe('private, no-store');
    });

    it('kiểm duyệt viên không xóa thẳng được, chỉ ẩn được qua báo cáo và thấy đoạn trích', async () => {
      const s = await scene(visibility);
      expect((await as.mod.delete(`/api/posts/${s.postId}`)).status).toBe(404);
      const report = await as.leader.post('/api/reports').send({ targetType: 'POST', targetId: s.postId, reason: 'Xấu' });
      expect(report.status).toBe(201);
      const open = await as.mod.get('/api/moderation/reports');
      expect(open.body.items[0].target.summary).toBe('Chuyện riêng trong nhóm');
      const hide = await as.mod.post(`/api/moderation/reports/${report.body.id}/hide`).send({});
      expect(hide.status).toBeLessThan(300);
      expect((await as.leader.get(`/api/posts/${s.postId}`)).status).toBe(404);
    });

    it('tác giả đã rời nhóm không nhận thông báo về bình luận mới', async () => {
      const s = await scene(visibility);
      await leave(s.groupId, ids.author);
      expect((await as.leader.post(`/api/posts/${s.postId}/comments`).send({ body: 'Nói xấu' })).status).toBe(201);
      expect(await ctx.prisma.notification.count({ where: { userId: ids.author } })).toBe(0);
    });
  });

  describe('nhóm công khai', () => {
    it('người ngoài đọc và tìm được, không có trong bảng tin của họ, không tương tác được', async () => {
      const s = await scene('PUBLIC');
      const got = await reach(as.outsider, s);
      expect(got.lists).toEqual({ feed: false, count: 0, search: true, profile: false });
      expect(got.direct).toEqual({
        post: 200, comments: 200, image: 200, imageUrl: 200, comment: 403, react: 403, unreact: 403, reportPost: 201, reportComment: 201,
      });
      expect((await as.outsider.get(`/api/posts/${s.postId}`)).body).toMatchObject({ canInteract: false, canModerate: false });
    });

    it('ảnh được giữ trong trình duyệt như bài thường', async () => {
      const s = await scene('PUBLIC');
      const res = await as.outsider.get(`/api/attachments/${s.imageId}/content`);
      expect(res.headers['cache-control']).toContain('max-age=86400');
    });
  });

  describe('bài đang chờ duyệt', () => {
    it('không có trong danh sách nào; người ngoài không mở được kể cả nhóm công khai', async () => {
      const s = await scene('PUBLIC', { pendingAt: new Date() });
      expect(await reach(as.outsider, s)).toEqual({ lists: NOTHING, direct: all404 });
      expect((await reach(as.leader, s)).lists).toEqual(NOTHING);
    });

    it('tác giả và trưởng nhóm mở được, chưa ai bình luận được', async () => {
      const s = await scene('PRIVATE', { pendingAt: new Date() });
      for (const who of ['author', 'leader'] as const) {
        const res = await as[who].get(`/api/posts/${s.postId}`);
        expect(res.status).toBe(200);
        expect(res.body.pending).toBe(true);
        expect((await as[who].get(`/api/attachments/${s.imageId}/content`)).status).toBe(200);
        expect((await as[who].post(`/api/posts/${s.postId}/comments`).send({ body: 'Chào' })).status).toBe(409);
      }
    });
  });

  it('nhóm bị kiểm duyệt ẩn: cả thành viên cũng không đọc được bài', async () => {
    const s = await scene('PUBLIC');
    await ctx.prisma.socialGroup.update({ where: { id: s.groupId }, data: { hiddenAt: new Date() } });
    expect(await reach(as.leader, s)).toEqual({ lists: NOTHING, direct: all404 });
  });

  it('bài thường vẫn như cũ: không thuộc nhóm nào, ai cũng tương tác được', async () => {
    const res = await as.author.post('/api/posts').send({ topic: 'LIFE', body: 'Bài thường' });
    expect(res.body).toMatchObject({ group: null, pending: false, pinnedAt: null, canInteract: true, canModerate: false });
    expect((await as.outsider.get('/api/feed')).body.items).toHaveLength(1);
    expect((await as.outsider.post(`/api/posts/${res.body.id}/comments`).send({ body: 'Chào' })).status).toBe(201);
  });

  it('không đăng vào nhóm qua đường đăng bài thường', async () => {
    const s = await scene('PRIVATE');
    const res = await as.outsider.post('/api/posts').send({ topic: 'LIFE', body: 'Lẻn vào', groupId: s.groupId });
    expect(res.body.group).toBeNull();
  });
});
