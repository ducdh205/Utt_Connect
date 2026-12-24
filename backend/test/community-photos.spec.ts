import { randomUUID } from 'node:crypto';
import type { CommunityPostDto, ReportDto } from '@utt/shared';
import { StorageService } from '../src/config/storage.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, whileLocked, type Ctx } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const POSTS = '/api/community/posts';

type Agent = Awaited<ReturnType<typeof loginAs>>;
type Input = Record<string, unknown>;

describe('ảnh trong bài Cộng đồng', () => {
  let ctx: Ctx;
  let storage: StorageService;
  let author: Agent;
  let viewer: Agent;
  let mod: Agent;
  let ids: { author: string; viewer: string; mod: string };

  beforeAll(async () => {
    ctx = await bootApp();
    storage = ctx.app.get(StorageService);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    const f = makeFactories(ctx.prisma);
    ids = {
      author: (await f.user({ email: 'a@demo.test', name: 'An' })).id,
      viewer: (await f.user({ email: 'b@demo.test', name: 'Bình' })).id,
      mod: (await f.user({ email: 'mod@demo.test', role: 'MODERATOR' })).id,
    };
    author = await loginAs(ctx, 'a@demo.test');
    viewer = await loginAs(ctx, 'b@demo.test');
    mod = await loginAs(ctx, 'mod@demo.test');
  });
  afterEach(() => jest.restoreAllMocks());

  const upload = async (agent = author, file = PNG, name = 'a.png'): Promise<string> => {
    const res = await agent.post('/api/uploads').attach('file', file, name);
    expect(res.status).toBe(201);
    return res.body.id;
  };
  const uploads = async (n: number): Promise<string[]> => {
    const made: string[] = [];
    for (let i = 0; i < n; i++) made.push(await upload());
    return made;
  };
  const post = (photoIds: unknown, change: Input = {}) =>
    author.post(POSTS).send({ kind: 'STUDY_BUDDY', body: 'Tìm bạn ôn thi', photoIds, ...change });
  async function make(photoIds: string[], change: Input = {}): Promise<CommunityPostDto> {
    const res = await post(photoIds, change);
    expect([res.status, res.body.message]).toEqual([201, undefined]);
    return res.body;
  }
  const edit = (id: string, change: Input) => author.patch(`${POSTS}/${id}`).send(change);
  const get = (id: string, agent = author) => agent.get(`${POSTS}/${id}`);
  const open = (photoId: string, agent = author) => agent.get(`/api/attachments/${photoId}/content`);
  const statusOf = async (photoId: string, agent = author) => (await open(photoId, agent)).status;
  const photosOf = async (id: string) => (await get(id)).body.photos.map((p: { id: string }) => p.id);
  const keyOf = async (id: string) => (await ctx.prisma.attachment.findUniqueOrThrow({ where: { id } })).storageKey;
  const block = (blockerId: string, blockedId: string) => ctx.prisma.block.create({ data: { blockerId, blockedId } });
  const report = async (targetId: string, targetType = 'STUDY_POST'): Promise<ReportDto> => {
    const res = await viewer.post('/api/reports').send({ targetType, targetId, reason: 'Ảnh xấu' });
    expect(res.status).toBe(201);
    return res.body;
  };

  describe('đăng', () => {
    it('ảnh kèm kích thước, xếp theo lúc tải lên; có ở bài, danh sách; bài không ảnh thì rỗng', async () => {
      const [a, b] = await uploads(2);
      const photos = [a, b].map((id) => ({ id, url: `/api/attachments/${id}/content`, width: 1, height: 1 }));
      const made = await make([b, a]);
      expect(made.photos).toEqual(photos);
      expect((await get(made.id, viewer)).body.photos).toEqual(photos);
      await make([]);
      const list = (await viewer.get(`${POSTS}?kind=STUDY_BUDDY`)).body.items;
      expect(list.map((p: CommunityPostDto) => p.photos).sort((x: [], y: []) => x.length - y.length)).toEqual([
        [],
        photos,
      ]);
      const res = await open(a, viewer);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, no-store');
    });

    it('ảnh của người khác, ảnh đã dùng, tệp PDF, 5 ảnh, mã lặp → 422 và không có bài nào', async () => {
      const [used, ...five] = await uploads(6);
      await make([used]);
      const wrong = {
        'người khác': [await upload(viewer)],
        'đã dùng': [used],
        PDF: [await upload(author, PDF, 'a.pdf')],
        '5 ảnh': five,
        lặp: [five[0], five[0]],
        'lẫn một ảnh sai': [five[0], used],
      };
      for (const [name, photoIds] of Object.entries(wrong))
        expect([name, (await post(photoIds)).status]).toEqual([name, 422]);
      expect(await ctx.prisma.communityPost.count()).toBe(1);
      expect((await make(five.slice(0, 4))).photos).toHaveLength(4);
    });

    it.each([
      ['chuỗi', 'abc'],
      ['đối tượng', { 0: 'abc' }],
      ['số', [1]],
      ['mã sai dạng', ['abc']],
      ['lồng nhau', [[randomUUID()]]],
      ['ký tự \\u0000', ['a\u0000b']],
      ['mã không tồn tại', [randomUUID()]],
    ])('photoIds là %s → 422 lúc đăng và lúc sửa', async (_name, photoIds) => {
      const photo = await upload();
      const { id } = await make([photo]);
      expect((await post(photoIds)).status).toBe(422);
      expect((await edit(id, { photoIds })).status).toBe(422);
      expect(await photosOf(id)).toEqual([photo]);
    });

    it('ảnh không dùng được thì nói cách sửa', async () => {
      const res = await post([await upload(viewer)]);
      expect([res.status, res.body.message]).toEqual([
        422,
        'Có ảnh không dùng được. Hãy bỏ ảnh đó rồi thêm lại ảnh PNG hoặc JPEG.',
      ]);
    });

    it('hai lần đăng cùng lúc cùng một ảnh: đúng một lần thành công', async () => {
      const photo = await upload();
      const statuses = await whileLocked(ctx.prisma, 'Attachment', photo, [
        () => post([photo]).then((r) => r.status),
        () => post([photo]).then((r) => r.status),
      ]);
      expect(statuses.sort()).toEqual([201, 422]);
      expect(await ctx.prisma.communityPost.count()).toBe(1);
    });

    it('ảnh đang ở bài Cộng đồng thì không gửi tin nhắn, đăng Chợ, làm ảnh hồ sơ được; ảnh Chợ cũng không dùng lại ở đây', async () => {
      const photo = await upload();
      const made = await make([photo]);
      const conv = (await author.post('/api/conversations/direct').send({ userId: ids.viewer })).body.id;
      const listing = (photoIds: string[]) =>
        author.post('/api/market/listings').send({ title: 'Sách', price: 1000, category: 'Giáo trình', photoIds });
      const statuses = {
        message: (
          await author
            .post(`/api/conversations/${conv}/messages`)
            .send({ clientId: randomUUID(), body: '', attachmentIds: [photo] })
        ).status,
        listing: (await listing([photo])).status,
        avatar: (await author.patch('/api/me/profile').send({ avatarId: photo })).status,
      };
      expect(statuses).toEqual({ message: 422, listing: 422, avatar: 422 });
      expect(await photosOf(made.id)).toEqual([photo]);

      const sold = await upload();
      expect((await listing([sold])).status).toBe(201);
      const res = await post([sold]);
      expect(res.status).toBe(422);
      expect(await statusOf(sold)).toBe(200);
    });
  });

  describe('sửa', () => {
    it('bỏ một ảnh, thêm một ảnh: còn đúng hai ảnh, ảnh bị bỏ mất cả dòng lẫn tệp', async () => {
      const [a, b, c] = await uploads(3);
      const { id } = await make([a, b]);
      const key = await keyOf(a);
      ctx.clock.advance(60_000);
      const res = await edit(id, { photoIds: [b, c] });
      expect(res.status).toBe(200);
      expect(res.body.photos.map((p: { id: string }) => p.id)).toEqual([b, c]);
      expect(res.body.editedAt).toBe(ctx.clock.now().toISOString());
      expect([await statusOf(a), await statusOf(b), await statusOf(c)]).toEqual([404, 200, 200]);
      expect(await ctx.prisma.attachment.count({ where: { id: a } })).toBe(0);
      await expect(storage.read(key)).rejects.toMatchObject({ status: 404 });
    });

    it('gửi lại đúng danh sách cũ, dù khác thứ tự, thì editedAt giữ nguyên; không gửi thì ảnh giữ nguyên; null hay [] thì bỏ hết', async () => {
      const [a, b] = await uploads(2);
      const made = await make([a, b]);
      expect(made.photos).toHaveLength(2);
      ctx.clock.advance(60_000);
      expect((await edit(made.id, { photoIds: [b, a] })).body).toEqual(made);
      const edited = (await edit(made.id, { body: 'Đổi chữ' })).body;
      expect(edited.photos).toEqual(made.photos);
      expect((await edit(made.id, { photoIds: null })).body.photos).toEqual([]);
      const other = await make([await upload()]);
      expect((await edit(other.id, { photoIds: [] })).body.photos).toEqual([]);
    });

    it('sửa bị 422 thì không mất ảnh nào', async () => {
      const [a, b] = await uploads(2);
      const { id } = await make([a, b]);
      const remove = jest.spyOn(storage, 'remove');
      expect((await edit(id, { photoIds: [b], body: '' })).status).toBe(422);
      expect((await edit(id, { photoIds: [await upload(viewer)] })).status).toBe(422);
      expect((await edit(id, { photoIds: [b, await upload(author, PDF, 'a.pdf')] })).status).toBe(422);
      expect(await photosOf(id)).toEqual([a, b]);
      expect([await statusOf(a), await statusOf(b)]).toEqual([200, 200]);
      expect(remove).not.toHaveBeenCalled();
    });

    it('chỉ xóa tệp trong kho khi đã ghi xong; kho lỗi thì sửa vẫn được', async () => {
      const [a, b] = await uploads(2);
      const { id } = await make([a, b]);
      const key = await keyOf(a);
      let rowsLeft = -1;
      const remove = jest.spyOn(storage, 'remove').mockImplementation(async () => {
        rowsLeft = await ctx.prisma.attachment.count({ where: { id: a } }); // kết nối khác: chỉ thấy điều đã commit
        throw new Error('kho đang hỏng');
      });
      const res = await edit(id, { photoIds: [b] });
      expect(res.status).toBe(200);
      expect(remove.mock.calls).toEqual([[key]]);
      expect(rowsLeft).toBe(0);
      expect(await photosOf(id)).toEqual([b]);
      expect(await statusOf(a)).toBe(404);
    });

    it('máy khác vừa bỏ ảnh A rồi mình gửi [A, B] → 422, B vẫn mở được', async () => {
      const [a, b] = await uploads(2);
      const { id } = await make([a, b]);
      expect((await edit(id, { photoIds: [b] })).status).toBe(200);
      expect((await edit(id, { photoIds: [a, b], body: 'Lưu sau' })).status).toBe(422);
      expect(await photosOf(id)).toEqual([b]);
      expect(await statusOf(b)).toBe(200);
    });

    it.each([
      ['bỏ A trước, giữ A sau', ['drop', 'keep'], [200, 422]],
      ['giữ A trước, bỏ A sau', ['keep', 'drop'], [200, 200]],
    ])('hai máy cùng lưu, %s: bài không bao giờ còn ảnh đã xóa', async (_name, order, expected) => {
      const [a, b, c] = await uploads(3);
      const { id } = await make([a, b]);
      const save: Record<string, () => Promise<number>> = {
        drop: () => edit(id, { photoIds: [b] }).then((r) => r.status),
        keep: () => edit(id, { photoIds: [a, b, c] }).then((r) => r.status),
      };
      const statuses = await whileLocked(
        ctx.prisma,
        'CommunityPost',
        id,
        order.map((name) => save[name]),
      );
      expect(statuses).toEqual(expected);
      expect(await photosOf(id)).toEqual([b]);
      expect([await statusOf(a), await statusOf(b)]).toEqual([404, 200]);
    });
  });

  describe('ai xem được ảnh', () => {
    it.each(['tác giả chặn', 'bị tác giả chặn'])(
      'chặn nhau (%s) → 404 cả hai đường lấy ảnh; bỏ chặn thì xem lại được',
      async (way) => {
        const photo = await upload();
        await make([photo]);
        expect(await statusOf(photo, viewer)).toBe(200);
        await (way === 'tác giả chặn' ? block(ids.viewer, ids.author) : block(ids.author, ids.viewer));
        expect(await statusOf(photo, viewer)).toBe(404);
        expect((await viewer.get(`/api/attachments/${photo}/url`)).status).toBe(404);
        expect(await statusOf(photo)).toBe(200);
        await ctx.prisma.block.deleteMany();
        expect(await statusOf(photo, viewer)).toBe(200);
      },
    );

    it('bài đã xóa → 404 với mọi người, kể cả tác giả và kiểm duyệt viên khi không có báo cáo', async () => {
      const photo = await upload();
      const { id } = await make([photo]);
      expect((await author.delete(`${POSTS}/${id}`)).status).toBe(200);
      for (const agent of [author, viewer, mod]) expect(await statusOf(photo, agent)).toBe(404);
    });

    it('bài ẩn qua báo cáo: chỉ kiểm duyệt viên còn xem được ảnh, còn mở bài thì vẫn 404', async () => {
      const photo = await upload();
      const { id } = await make([photo]);
      const { id: reportId } = await report(id);
      expect((await mod.post(`/api/moderation/reports/${reportId}/hide`).send({})).status).toBeLessThan(300);
      expect([await statusOf(photo), await statusOf(photo, viewer), await statusOf(photo, mod)]).toEqual([
        404, 404, 200,
      ]);
      expect((await open(photo, mod)).headers['cache-control']).toBe('private, no-store');
      expect((await get(id, mod)).status).toBe(404);
    });

    it('kiểm duyệt viên chặn nhau với tác giả: xem được ảnh khi bài có báo cáo, kể cả báo cáo đã bỏ qua', async () => {
      const [photo, other] = await uploads(2);
      const { id } = await make([photo]);
      await make([other]);
      await block(ids.author, ids.mod);
      expect(await statusOf(photo, mod)).toBe(404);
      const { id: reportId } = await report(id);
      expect(await statusOf(photo, mod)).toBe(200);
      expect((await mod.post(`/api/moderation/reports/${reportId}/dismiss`).send({})).status).toBeLessThan(300);
      expect([await statusOf(photo, mod), await statusOf(other, mod)]).toEqual([200, 404]);
      expect((await get(id, mod)).status).toBe(404);
    });
  });

  it.each([
    ['STUDY_POST', {}, 'Tìm bạn ôn thi'],
    ['CLASSIFIED', { kind: 'JOB', side: 'OFFER', title: 'Tuyển phục vụ' }, 'Tuyển phục vụ: Tìm bạn ôn thi'],
  ])('danh sách báo cáo %s có ảnh và chữ của bài, cả sau khi ẩn', async (type, change, summary) => {
    const made = await make(await uploads(2), change);
    const { id: reportId } = await report(made.id, type);
    const listed = async (status: string) =>
      (await mod.get(`/api/moderation/reports?status=${status}`)).body.items[0].target;
    expect(await listed('OPEN')).toMatchObject({ photos: made.photos, summary, hidden: false });
    expect((await mod.post(`/api/moderation/reports/${reportId}/hide`).send({})).status).toBeLessThan(300);
    expect(await listed('RESOLVED')).toMatchObject({ photos: made.photos, summary, hidden: true });
  });
});
