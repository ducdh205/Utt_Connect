import type { CommunityPostDto } from '@utt/shared';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const POSTS = '/api/community/posts';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);

type Agent = Awaited<ReturnType<typeof loginAs>>;

describe('tài khoản bị khóa thì bài Cộng đồng ẩn theo, mở khóa thì hiện lại', () => {
  let ctx: Ctx;
  let author: Agent;
  let viewer: Agent;
  let mod: Agent;
  let admin: Agent;
  let authorId: string;
  let courseId: string;

  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.clock.set('2026-12-08T03:00:00Z');
    const f = makeFactories(ctx.prisma);
    authorId = (await f.user({ email: 'a@demo.test' })).id;
    const viewerId = (await f.user({ email: 'b@demo.test' })).id;
    await f.user({ email: 'mod@demo.test', role: 'MODERATOR' });
    await f.user({ email: 'admin@demo.test', role: 'ADMIN' });
    ({ courseId } = await f.section({ lecturerId: viewerId }));
    [author, viewer, mod, admin] = await Promise.all(
      ['a', 'b', 'mod', 'admin'].map((n) => loginAs(ctx, `${n}@demo.test`)),
    );
  });

  async function make(agent = author, change: Record<string, unknown> = {}): Promise<string> {
    ctx.clock.advance(1000);
    const res = await agent
      .post(POSTS)
      .send({ kind: 'TUTOR', side: 'OFFER', body: 'Kèm Giải tích', courseId, ...change });
    expect([res.status, res.body.message]).toEqual([201, undefined]);
    return res.body.id;
  }
  async function setLocked(locked: boolean) {
    const res = await admin.post(`/api/admin/users/${authorId}/${locked ? 'lock' : 'unlock'}`).send({});
    expect(res.status).toBe(200);
  }
  const get = (id: string, agent = viewer) => agent.get(`${POSTS}/${id}`);
  const save = (id: string, agent = viewer) => {
    ctx.clock.advance(1000);
    return agent.post(`${POSTS}/${id}/save`);
  };
  const report = (targetId: string, agent = viewer) =>
    agent.post('/api/reports').send({ targetType: 'STUDY_POST', targetId, reason: 'Vi phạm' });
  const openPhoto = (photoId: string, agent = viewer) => agent.get(`/api/attachments/${photoId}/content`);
  const items = async (path: string, agent = viewer) => (await agent.get(path)).body.items;
  const idsIn = async (path: string, agent = viewer) => (await items(path, agent)).map((p: CommunityPostDto) => p.id);
  const row = (id: string) => ctx.prisma.communityPost.findUniqueOrThrow({ where: { id } });
  async function withPhoto() {
    const photoId = (await author.post('/api/uploads').attach('file', PNG, 'a.png')).body.id as string;
    return { photoId, id: await make(author, { photoIds: [photoId] }) };
  }

  it.each(['người thường', 'kiểm duyệt viên'])('%s: mất ở mọi đường, mở khóa thì về y như cũ', async (who) => {
    const agent = who === 'người thường' ? viewer : mod;
    const older = await make(admin, { courseId: null });
    const { id, photoId } = await withPhoto();
    const done = await make();
    const newer = await make(admin, { courseId: null });
    for (const saved of [id, done]) expect((await save(saved, agent)).status).toBe(200);
    expect((await author.post(`${POSTS}/${done}/done`)).status).toBe(200);

    const look = async () => ({
      list: await items(`${POSTS}?kind=TUTOR`, agent),
      search: await idsIn(`${POSTS}?kind=TUTOR&q=giai+tich&side=OFFER`, agent),
      byCourse: await idsIn(`${POSTS}?kind=TUTOR&courseId=${courseId}`, agent),
      courses: await items('/api/community/courses?kind=TUTOR', agent),
      saved: await items(`${POSTS}/saved`, agent),
      post: (await get(id, agent)).body,
      donePost: (await get(done, agent)).body,
      photo: (await openPhoto(photoId, agent)).status,
      row: await row(id),
    });
    const before = await look();
    expect(before.list.map((p: CommunityPostDto) => p.id)).toEqual([newer, id, older]);
    expect(before.saved.map((p: CommunityPostDto) => p.id)).toEqual([done, id]);
    expect([before.byCourse, before.courses.length, before.photo]).toEqual([[id], 1, 200]);

    await setLocked(true);
    const gone = { code: 'NOT_FOUND', message: 'Không tìm thấy bài đăng này.' };
    expect(await look()).toEqual({
      list: [before.list[0], before.list[2]],
      search: [newer, older],
      byCourse: [],
      courses: [],
      saved: [],
      post: gone,
      donePost: gone,
      photo: 404,
      row: before.row,
    });
    for (const target of [id, done]) {
      expect((await save(target, agent)).status).toBe(404);
      const contact = await agent.post(`${POSTS}/${target}/contact`);
      expect([contact.status, contact.body]).toEqual([404, gone]);
      expect((await report(target, agent)).status).toBe(404);
      expect((await agent.delete(`${POSTS}/${target}`)).status).toBe(404);
      expect((await agent.patch(`${POSTS}/${target}`).send({ body: 'x' })).status).toBe(404);
    }
    expect(await ctx.prisma.conversation.count()).toBe(0);

    await setLocked(false);
    expect(await look()).toEqual(before);
    expect(await idsIn(`${POSTS}/mine`, await loginAs(ctx, 'a@demo.test'))).toEqual([done, id]);
  });

  it('bài đã ẩn hay đã xóa thì mở khóa cũng không hiện lại', async () => {
    const [hidden, removed, kept] = [await make(), await make(), await make()];
    expect((await mod.delete(`${POSTS}/${hidden}`)).status).toBe(200);
    expect((await author.delete(`${POSTS}/${removed}`)).status).toBe(200);
    await setLocked(true);
    await setLocked(false);
    expect(await idsIn(`${POSTS}?kind=TUTOR`)).toEqual([kept]);
  });

  it('phân trang không lặp, không sót khi có bài bị loại', async () => {
    const wanted: string[] = [];
    for (let i = 0; i < 5; i++) {
      wanted.unshift(await make(admin));
      for (let j = 0; j < 3; j++) await make();
    }
    for (const id of await idsIn(`${POSTS}?kind=TUTOR&limit=50`)) await save(id);
    await setLocked(true);
    for (const [path, order] of [
      [`${POSTS}?kind=TUTOR&q=kem&limit=2`, wanted],
      [`${POSTS}/saved?limit=2`, [...wanted].reverse()],
    ] as const) {
      const pages: string[][] = [];
      let cursor: string | null = null;
      do {
        const { body }: { body: { items: CommunityPostDto[]; nextCursor: string | null } } = await viewer
          .get(path)
          .query(cursor ? { cursor } : {});
        pages.push(body.items.map((p) => p.id));
        cursor = body.nextCursor;
      } while (cursor && pages.length < 10);
      expect(pages.map((p) => p.length)).toEqual([2, 2, 1]);
      expect(pages.flat()).toEqual(order);
    }
  });

  it('bài đã bị báo cáo: kiểm duyệt viên vẫn xem được chữ và ảnh, ẩn và bỏ ẩn được', async () => {
    const { id, photoId } = await withPhoto();
    const { photoId: unreported } = await withPhoto();
    const reportId = (await report(id)).body.id;
    await setLocked(true);
    const [listed] = await items('/api/moderation/reports?status=OPEN', mod);
    expect(listed).toMatchObject({ id: reportId, target: { summary: 'Kèm Giải tích', hidden: false, authorId } });
    expect(listed.target.photos).toHaveLength(1);
    expect([(await openPhoto(photoId, mod)).status, (await openPhoto(unreported, mod)).status]).toEqual([200, 404]);
    const act = async (action: string) =>
      (await mod.post(`/api/moderation/reports/${reportId}/${action}`).send({})).status;
    expect(await act('hide')).toBe(200);
    expect((await row(id)).hiddenAt).not.toBeNull();
    expect(await act('unhide')).toBe(200);
    expect((await get(id)).status).toBe(404);
    await setLocked(false);
    expect((await get(id)).status).toBe(200);
  });
});
