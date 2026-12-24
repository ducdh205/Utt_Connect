import { StorageService } from '../src/config/storage.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

type Agent = ReturnType<Ctx['http']>;

describe('hội nhóm: lập, xem, sửa, giải tán', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let sv1: Agent;
  let sv2: Agent;
  let ids: { sv1: string; sv2: string };

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ids = {
      sv1: (await f.user({ email: 'sv1@demo.test', name: 'Sinh Viên Một' })).id,
      sv2: (await f.user({ email: 'sv2@demo.test', name: 'Sinh Viên Hai' })).id,
    };
    sv1 = await loginAs(ctx, 'sv1@demo.test');
    sv2 = await loginAs(ctx, 'sv2@demo.test');
  });
  afterEach(() => jest.restoreAllMocks());

  async function make(agent: Agent, body: Record<string, unknown> = {}) {
    const res = await agent.post('/api/groups').send({ name: 'Nhóm Chạy Bộ', visibility: 'PUBLIC', ...body });
    expect(res.status).toBe(201);
    return res.body as { id: string };
  }
  async function upload(agent: Agent, buf = PNG, name = 'a.png') {
    const res = await agent.post('/api/uploads').attach('file', buf, name);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }
  const addMember = (groupId: string, userId: string, role: 'DEPUTY' | 'MEMBER' = 'MEMBER') =>
    ctx.prisma.socialGroupMember.create({ data: { groupId, userId, role, status: 'ACTIVE', joinedAt: new Date() } });

  it('lập là dùng ngay, người lập là trưởng nhóm', async () => {
    const res = await sv1.post('/api/groups').send({ name: '  Nhóm Chạy Bộ ', description: 'Chạy mỗi sáng', rules: 'Đúng giờ', visibility: 'PRIVATE', approvePosts: true });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Nhóm Chạy Bộ', description: 'Chạy mỗi sáng', rules: 'Đúng giờ', visibility: 'PRIVATE', approvePosts: true,
      coverUrl: null, memberCount: 1, myStatus: 'ACTIVE', myRole: 'LEADER', canViewContent: true, pendingMembers: 0, pendingPosts: 0,
    });
  });

  it('tên có nhiều khoảng trắng liền nhau thì gộp thành một, cả khi lập và khi sửa', async () => {
    const g = await make(sv1, { name: 'Nhóm  Chạy \t Bộ' });
    expect((await sv1.get(`/api/groups/${g.id}`)).body.name).toBe('Nhóm Chạy Bộ');
    expect((await sv1.patch(`/api/groups/${g.id}`).send({ name: ' Nhóm   Đi  Bộ ' })).body.name).toBe('Nhóm Đi Bộ');
  });

  it.each([
    ['tên trống', { name: '  ' }],
    ['tên quá dài', { name: 'a'.repeat(101) }],
    ['thiếu tên', { name: undefined }],
    ['mô tả quá dài', { description: 'a'.repeat(1001) }],
    ['nội quy quá dài', { rules: 'a'.repeat(3001) }],
    ['kiểu nhóm lạ', { visibility: 'OPEN' }],
    ['tên thô tục', { name: 'Nhóm đm' }],
  ])('%s → 422', async (_label, body) => {
    const res = await sv1.post('/api/groups').send({ name: 'Nhóm', visibility: 'PUBLIC', ...body });
    expect(res.status).toBe(422);
  });

  it('đang bị hạn chế đăng bài thì không lập được', async () => {
    await ctx.prisma.restriction.create({ data: { userId: ids.sv1, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 86_400_000) } });
    const res = await sv1.post('/api/groups').send({ name: 'Nhóm', visibility: 'PUBLIC' });
    expect(res.status).toBe(403);
  });

  it('Khám phá có nhóm công khai và riêng tư, không bao giờ có nhóm ẩn của người khác', async () => {
    await make(sv1, { name: 'Chạy Bộ Đống Đa' });
    await make(sv1, { name: 'Chạy Bộ Riêng', visibility: 'PRIVATE' });
    const secret = await make(sv1, { name: 'Chạy Bộ Bí Mật', visibility: 'SECRET' });

    const names = async (path: string) => ((await sv2.get(path)).body.items as { name: string }[]).map((g) => g.name).sort();
    expect(await names('/api/groups')).toEqual(['Chạy Bộ Riêng', 'Chạy Bộ Đống Đa']);
    expect(await names('/api/groups?q=chay bo dong da')).toEqual(['Chạy Bộ Đống Đa']);
    expect(await names(`/api/groups?q=${encodeURIComponent('Chạy Bộ Bí Mật')}`)).toEqual([]);
    expect(await names('/api/groups?q=%25')).toEqual([]);
    expect((await sv2.get(`/api/groups/${secret.id}`)).status).toBe(404);
  });

  it('Khám phá phân trang không lặp, không sót', async () => {
    for (let i = 0; i < 5; i++) await make(sv1, { name: `Nhóm ${i}` });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: { body: { items: { name: string }[]; nextCursor: string | null } } = await sv2.get(`/api/groups?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...res.body.items.map((g) => g.name));
      cursor = res.body.nextCursor;
    } while (cursor && seen.length < 20);
    expect(seen).toEqual(['Nhóm 4', 'Nhóm 3', 'Nhóm 2', 'Nhóm 1', 'Nhóm 0']);
  });

  it('nhóm riêng tư: người ngoài thấy trang giới thiệu, chưa xem được nội dung', async () => {
    const g = await make(sv1, { visibility: 'PRIVATE', description: 'Giới thiệu' });
    const res = await sv2.get(`/api/groups/${g.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ description: 'Giới thiệu', memberCount: 1, myStatus: null, myRole: null, canViewContent: false });
  });

  it('Nhóm của tôi gồm nhóm đã vào, đang xin vào và được mời, không gồm nhóm bị cấm', async () => {
    const status = { 'Đã vào': 'ACTIVE', 'Đang xin': 'REQUESTED', 'Được mời': 'INVITED', 'Bị cấm': 'BANNED' } as const;
    for (const [name, s] of Object.entries(status)) {
      const g = await make(sv1, { name, visibility: 'SECRET' });
      await ctx.prisma.socialGroupMember.create({ data: { groupId: g.id, userId: ids.sv2, status: s } });
    }
    const res = await sv2.get('/api/groups/mine');
    const mine = (res.body.items as { name: string; myStatus: string }[]).map((g) => [g.name, g.myStatus]);
    expect(Object.fromEntries(mine)).toEqual({ 'Đã vào': 'ACTIVE', 'Đang xin': 'REQUESTED', 'Được mời': 'INVITED' });
  });

  it('được mời vào nhóm ẩn thì mở được trang giới thiệu nhưng chưa xem được nội dung', async () => {
    const g = await make(sv1, { visibility: 'SECRET' });
    await ctx.prisma.socialGroupMember.create({ data: { groupId: g.id, userId: ids.sv2, status: 'INVITED' } });
    const res = await sv2.get(`/api/groups/${g.id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ myStatus: 'INVITED', canViewContent: false });
  });

  it('chỉ trưởng nhóm sửa được', async () => {
    const g = await make(sv1);
    await addMember(g.id, ids.sv2, 'DEPUTY');
    expect((await sv2.patch(`/api/groups/${g.id}`).send({ name: 'Tên mới' })).status).toBe(403);
    const res = await sv1.patch(`/api/groups/${g.id}`).send({ name: 'Tên Mới', approvePosts: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Tên Mới', approvePosts: true });
    expect((await sv2.get('/api/groups?q=ten moi')).body.items).toHaveLength(1);
  });

  it.each([
    ['PRIVATE', 'PUBLIC', 409],
    ['SECRET', 'PUBLIC', 409],
    ['PUBLIC', 'PRIVATE', 200],
    ['PUBLIC', 'SECRET', 200],
    ['PRIVATE', 'SECRET', 200],
    ['SECRET', 'PRIVATE', 200],
    ['PRIVATE', 'PRIVATE', 200],
  ])('đổi kiểu nhóm %s → %s: %i', async (from, to, status) => {
    const g = await make(sv1, { visibility: from });
    const res = await sv1.patch(`/api/groups/${g.id}`).send({ visibility: to });
    expect(res.status).toBe(status);
  });

  describe('ảnh bìa', () => {
    it('chỉ nhận ảnh của chính mình, chưa dùng, đúng định dạng', async () => {
      const g = await make(sv1);
      expect((await sv1.patch(`/api/groups/${g.id}`).send({ coverId: await upload(sv2) })).status).toBe(422);
      expect((await sv1.patch(`/api/groups/${g.id}`).send({ coverId: await upload(sv1, PDF, 'a.pdf') })).status).toBe(422);
      const coverId = await upload(sv1);
      const res = await sv1.patch(`/api/groups/${g.id}`).send({ coverId });
      expect(res.status).toBe(200);
      expect(res.body.coverUrl).toBe(`/api/attachments/${coverId}/content`);
      const other = await make(sv1, { name: 'Nhóm khác' });
      expect((await sv1.patch(`/api/groups/${other.id}`).send({ coverId })).status).toBe(422);
    });

    it('đổi hoặc bỏ được ảnh bìa', async () => {
      const g = await make(sv1);
      await sv1.patch(`/api/groups/${g.id}`).send({ coverId: await upload(sv1) });
      const second = await upload(sv1);
      expect((await sv1.patch(`/api/groups/${g.id}`).send({ coverId: second })).body.coverUrl).toContain(second);
      expect((await sv1.patch(`/api/groups/${g.id}`).send({ coverId: null })).body.coverUrl).toBeNull();
    });

    it('theo quyền xem trang giới thiệu: riêng tư ai cũng xem, ẩn thì người ngoài 404', async () => {
      for (const [visibility, status] of [['PRIVATE', 200], ['SECRET', 404]] as const) {
        const g = await make(sv1, { visibility });
        const coverId = await upload(sv1);
        await sv1.patch(`/api/groups/${g.id}`).send({ coverId });
        expect((await sv1.get(`/api/attachments/${coverId}/content`)).status).toBe(200);
        expect((await sv2.get(`/api/attachments/${coverId}/content`)).status).toBe(status);
      }
    });
  });

  describe('giải tán', () => {
    async function filled() {
      const g = await make(sv1, { name: 'Nhóm Sắp Tan' });
      await addMember(g.id, ids.sv2, 'DEPUTY');
      const coverId = await upload(sv1);
      await sv1.patch(`/api/groups/${g.id}`).send({ coverId });
      const post = await ctx.prisma.post.create({ data: { authorId: ids.sv2, groupId: g.id, topic: 'LIFE', body: 'Bài' } });
      const imageId = await upload(sv2);
      await ctx.prisma.attachment.update({ where: { id: imageId }, data: { postId: post.id } });
      await ctx.prisma.comment.create({ data: { postId: post.id, authorId: ids.sv1, body: 'Bình luận' } });
      const files = await ctx.prisma.attachment.findMany({ where: { id: { in: [coverId, imageId] } } });
      return { id: g.id, keys: files.map((x) => x.storageKey) };
    }

    it('phải gõ đúng tên và phải là trưởng nhóm', async () => {
      const g = await filled();
      expect((await sv1.delete(`/api/groups/${g.id}`).send({ name: 'Sai tên' })).status).toBe(422);
      expect((await sv1.delete(`/api/groups/${g.id}`)).status).toBe(422);
      expect((await sv2.delete(`/api/groups/${g.id}`).send({ name: 'Nhóm Sắp Tan' })).status).toBe(403);
      expect(await ctx.prisma.socialGroup.count()).toBe(1);
    });

    it.each(['Nhóm Sắp Tan', 'Nhóm  Sắp Tan', ' Nhóm Sắp   Tan '])('tên cũ lưu hai dấu cách: gõ "%s" vẫn giải tán được', async (typed) => {
      const g = await filled();
      await ctx.prisma.socialGroup.update({ where: { id: g.id }, data: { name: 'Nhóm  Sắp Tan' } });
      expect((await sv1.delete(`/api/groups/${g.id}`).send({ name: 'NhómSắp Tan' })).status).toBe(422);
      expect((await sv1.delete(`/api/groups/${g.id}`).send({ name: typed })).status).toBe(200);
    });

    it('mất hẳn nhóm, thành viên, bài, bình luận, ảnh; nhật ký giữ tên nhóm', async () => {
      const g = await filled();
      expect((await sv1.delete(`/api/groups/${g.id}`).send({ name: 'Nhóm Sắp Tan' })).status).toBe(200);
      expect((await sv1.get(`/api/groups/${g.id}`)).status).toBe(404);
      const left = await Promise.all([
        ctx.prisma.socialGroup.count(),
        ctx.prisma.socialGroupMember.count(),
        ctx.prisma.post.count(),
        ctx.prisma.comment.count(),
        ctx.prisma.attachment.count(),
      ]);
      expect(left).toEqual([0, 0, 0, 0, 0]);
      const storage = ctx.app.get(StorageService);
      expect(g.keys).toHaveLength(2);
      for (const key of g.keys) await expect(storage.read(key)).rejects.toMatchObject({ status: 404 });
      const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'group.disband' } });
      expect(log).toMatchObject({ actorId: ids.sv1, targetId: g.id, meta: { name: 'Nhóm Sắp Tan' } });
    });

    it('kho ảnh lỗi thì nhóm vẫn mất và người dùng không nhận lỗi', async () => {
      const g = await filled();
      jest.spyOn(ctx.app.get(StorageService), 'remove').mockRejectedValue(new Error('kho ảnh hỏng'));
      expect((await sv1.delete(`/api/groups/${g.id}`).send({ name: 'Nhóm Sắp Tan' })).status).toBe(200);
      expect(await ctx.prisma.socialGroup.count()).toBe(0);
    });
  });
});
