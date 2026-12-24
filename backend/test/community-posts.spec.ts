import { randomUUID } from 'node:crypto';
import { communityReportType, toSearch, type CommunityKind, type CommunityPostDto } from '@utt/shared';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, whileLocked, type Ctx } from './helpers';

const NIL = '00000000-0000-4000-8000-000000000000';
const POSTS = '/api/community/posts';

type Agent = Awaited<ReturnType<typeof loginAs>>;
type Input = Record<string, unknown>;

/** Bài hợp lệ, đủ ô bắt buộc của từng mục. */
const VALID: Record<CommunityKind, Input> = {
  STUDY_BUDDY: { body: 'Tìm bạn ôn thi' },
  TUTOR: { side: 'OFFER', body: 'Nhận kèm Giải tích' },
  ROOM: { side: 'OFFER', title: 'Phòng khép kín', place: 'Đống Đa', price: 2_500_000, body: 'Gần trường' },
  ROOMMATE: { side: 'OFFER', title: 'Tìm người ở ghép', place: 'Thanh Xuân', price: 1_200_000, body: 'Còn một chỗ' },
  LOST_FOUND: { side: 'SEEK', title: 'Mất ví', place: 'Thư viện', happenedOn: '2026-12-01', body: 'Ví màu nâu' },
  JOB: { side: 'OFFER', title: 'Tuyển phục vụ', body: 'Làm buổi tối' },
};

describe('bài Cộng đồng: đăng, xem, sửa, xóa, liên hệ', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let author: Agent;
  let viewer: Agent;
  let mod: Agent;
  let ids: { author: string; viewer: string; mod: string };

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.clock.set('2026-12-08T03:00:00Z');
    ids = {
      author: (await f.user({ email: 'a@demo.test', name: 'An' })).id,
      viewer: (await f.user({ email: 'b@demo.test', name: 'Bình' })).id,
      mod: (await f.user({ email: 'mod@demo.test', role: 'MODERATOR' })).id,
    };
    author = await loginAs(ctx, 'a@demo.test');
    viewer = await loginAs(ctx, 'b@demo.test');
    mod = await loginAs(ctx, 'mod@demo.test');
  });

  const post = (kind: CommunityKind, change: Input = {}, agent = author) =>
    agent.post(POSTS).send({ kind, ...VALID[kind], ...change });
  async function make(kind: CommunityKind, change: Input = {}): Promise<CommunityPostDto> {
    const res = await post(kind, change);
    expect([res.status, res.body.message]).toEqual([201, undefined]);
    return res.body;
  }
  const edit = (id: string, change: Input, agent = author) => agent.patch(`${POSTS}/${id}`).send(change);
  const get = (id: string, agent = viewer) => agent.get(`${POSTS}/${id}`);
  const remove = (id: string, agent = author) => agent.delete(`${POSTS}/${id}`);
  const contact = (id: string, agent = viewer) => agent.post(`${POSTS}/${id}/contact`);
  const report = (targetType: string, targetId: string, agent = viewer) =>
    agent.post('/api/reports').send({ targetType, targetId, reason: 'Vi phạm' });
  const idsIn = async (kind: CommunityKind, agent = viewer) =>
    (await agent.get(`${POSTS}?kind=${kind}`)).body.items.map((p: CommunityPostDto) => p.id);
  const restrictPosting = () =>
    ctx.prisma.restriction.create({
      data: { userId: ids.author, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 3_600_000) },
    });
  /** Bài chuyển từ bảng cũ sang: chưa có ô riêng nào của mục. */
  const legacyRoom = () =>
    ctx.prisma.communityPost.create({
      data: {
        authorId: ids.author,
        kind: 'ROOM',
        title: 'Phòng cũ',
        body: 'Đăng từ trước',
        search: 'phong cu dang tu truoc',
        createdAt: new Date('2026-11-01T00:00:00Z'),
      },
    });

  describe('đăng', () => {
    it('Bạn học chỉ cần nội dung; trả về đủ trường, ô không có thì null', async () => {
      expect(await make('STUDY_BUDDY')).toEqual({
        id: expect.any(String),
        kind: 'STUDY_BUDDY',
        side: null,
        title: null,
        body: 'Tìm bạn ôn thi',
        course: null,
        price: null,
        payUnit: null,
        place: null,
        happenedOn: null,
        photos: [],
        author: { id: ids.author, name: 'An' },
        createdAt: '2026-12-08T03:00:00.000Z',
        editedAt: null,
        doneAt: null,
        mine: true,
        saved: false,
        canRemove: true,
      });
    });

    it.each(Object.keys(VALID) as CommunityKind[])('%s đủ ô bắt buộc → 201, xem lại đúng như đã đăng', async (kind) => {
      const made = await make(kind);
      expect(made).toMatchObject({ kind, ...VALID[kind] });
      expect((await get(made.id)).body).toEqual({ ...made, mine: false, canRemove: false });
      expect((await get(made.id, mod)).body).toEqual({ ...made, mine: false, canRemove: true });
    });

    it.each<[CommunityKind, string, string, string]>([
      ['ROOM', 'OFFER', 'title', 'Tiêu đề'],
      ['ROOM', 'OFFER', 'place', 'Khu vực'],
      ['ROOM', 'SEEK', 'place', 'Khu vực'],
      ['ROOM', 'OFFER', 'price', 'Giá mỗi tháng'],
      ['ROOMMATE', 'OFFER', 'title', 'Tiêu đề'],
      ['ROOMMATE', 'OFFER', 'place', 'Khu vực'],
      ['ROOMMATE', 'SEEK', 'place', 'Khu vực'],
      ['ROOMMATE', 'OFFER', 'price', 'Giá mỗi người mỗi tháng'],
      ['LOST_FOUND', 'OFFER', 'title', 'Tiêu đề'],
      ['LOST_FOUND', 'OFFER', 'place', 'Nơi nhặt được'],
      ['LOST_FOUND', 'SEEK', 'place', 'Nơi mất'],
      ['LOST_FOUND', 'OFFER', 'happenedOn', 'Ngày nhặt được'],
      ['LOST_FOUND', 'SEEK', 'happenedOn', 'Ngày mất'],
      ['JOB', 'SEEK', 'title', 'Tiêu đề'],
      ['STUDY_BUDDY', '', 'body', 'Nội dung'],
      ['JOB', 'OFFER', 'body', 'Nội dung'],
    ])('%s bên "%s" thiếu %s → 422 nêu tên ô "%s"', async (kind, side, field, label) => {
      for (const missing of [
        undefined,
        null,
        '  ',
        ...(field === 'price' ? [] : ['\u200b', '\u3164 \ufe0f\u2060', '\u2800']),
      ]) {
        const res = await post(kind, { side: side || undefined, [field]: missing });
        expect([res.status, res.body.message]).toEqual([422, `${label} không được để trống.`]);
      }
    });

    it.each<[CommunityKind, string]>([
      ['TUTOR', 'Hãy chọn Nhận dạy hoặc Cần gia sư.'],
      ['ROOM', 'Hãy chọn Cho thuê hoặc Cần thuê.'],
      ['ROOMMATE', 'Hãy chọn Có phòng, tìm người hoặc Tìm chỗ ở.'],
      ['LOST_FOUND', 'Hãy chọn Nhặt được hoặc Bị mất.'],
      ['JOB', 'Hãy chọn Tuyển người hoặc Tìm việc.'],
    ])('%s thiếu bên đăng → 422 "%s"', async (kind, message) => {
      for (const side of [undefined, null, ' ']) {
        const res = await post(kind, { side });
        expect([res.status, res.body.message]).toEqual([422, message]);
      }
    });

    it('chữ có emoji ghép, dấu nối không in được: giữ nguyên từng ký tự', async () => {
      const text = 'Nhà 👨‍👩‍👧 ❤️ vui\u200bvẻ';
      expect(await make('ROOM', { title: text, place: text, body: text })).toMatchObject({
        title: text,
        place: text,
        body: text,
      });
      expect((await make('STUDY_BUDDY', { body: '👍🏽' })).body).toBe('👍🏽');
    });

    it.each<[CommunityKind, Input, string]>([
      ['JOB', { price: 25_000 }, 'Hãy chọn lương tính theo giờ, ca hay tháng.'],
      ['JOB', { payUnit: 'HOUR' }, 'Hãy ghi số tiền lương, hoặc bỏ chọn theo giờ, ca, tháng.'],
      ['JOB', { price: 0, payUnit: 'HOUR' }, 'Lương phải từ 1 đến 2.000.000.000 đồng, không có số lẻ.'],
      ['ROOM', { price: 2.5 }, 'Giá mỗi tháng phải từ 1 đến 2.000.000.000 đồng, không có số lẻ.'],
      ['LOST_FOUND', { happenedOn: '2026-12-09' }, 'Ngày mất không đúng. Hãy chọn ngày từ năm 2000 tới hôm nay.'],
      ['LOST_FOUND', { happenedOn: '1999-12-31' }, 'Ngày mất không đúng. Hãy chọn ngày từ năm 2000 tới hôm nay.'],
      ['TUTOR', { courseId: NIL }, 'Không còn môn này. Hãy chọn môn khác hoặc để trống.'],
      ['ROOM', { title: 'Phòng vcl' }, 'Tiêu đề có từ không phù hợp ("vcl").'],
      ['ROOM', { place: 'vcl' }, 'Khu vực có từ không phù hợp ("vcl").'],
      ['LOST_FOUND', { place: 'vcl' }, 'Nơi mất có từ không phù hợp ("vcl").'],
      ['ROOM', { body: 'Đẹp VCL' }, 'Nội dung có từ không phù hợp ("VCL").'],
    ])('%s %j → 422 "%s"', async (kind, change, message) => {
      const res = await post(kind, change);
      expect([res.status, res.body.message]).toEqual([422, message]);
    });

    it.each(['ROOM', 'ROOMMATE'] as const)('%s bên cần: không ghi giá vẫn đăng được', async (kind) => {
      expect((await make(kind, { side: 'SEEK', price: undefined })).price).toBeNull();
    });

    it('Việc làm: lương và đơn vị phải đi cùng nhau, không có cả hai cũng được', async () => {
      expect((await post('JOB', { price: 25_000 })).status).toBe(422);
      expect((await post('JOB', { payUnit: 'HOUR' })).status).toBe(422);
      expect((await post('JOB', { price: 25_000, payUnit: 'YEAR' })).status).toBe(422);
      expect(await make('JOB', { price: 25_000, payUnit: 'HOUR', place: 'Cầu Giấy' })).toMatchObject({
        price: 25_000,
        payUnit: 'HOUR',
        place: 'Cầu Giấy',
      });
    });

    it.each<[CommunityKind, Input]>([
      ['STUDY_BUDDY', { price: 50_000 }],
      ['STUDY_BUDDY', { side: 'OFFER' }],
      ['TUTOR', { title: 'Tiêu đề' }],
      ['ROOM', { payUnit: 'MONTH' }],
      ['ROOM', { courseId: NIL }],
      ['LOST_FOUND', { price: 50_000 }],
      ['JOB', { happenedOn: '2026-12-01' }],
    ])('%s gửi ô không thuộc mục %j → 422', async (kind, extra) => {
      expect((await post(kind, extra)).status).toBe(422);
      expect(await ctx.prisma.communityPost.count()).toBe(0);
    });

    it.each([0, -1, 2.5, 2_000_000_001, 1e20, '2500000', [2_500_000]])('giá %j → 422', async (price) => {
      expect((await post('ROOM', { price })).status).toBe(422);
    });

    it('giá đúng bằng hai đầu cho phép thì nhận', async () => {
      expect((await make('ROOM', { price: 1 })).price).toBe(1);
      expect((await make('ROOM', { price: 2_000_000_000 })).price).toBe(2_000_000_000);
    });

    it('mục lạ, bên đăng lạ, chữ quá dài, ký tự \\u0000 → 422', async () => {
      expect((await author.post(POSTS).send({ body: 'x' })).status).toBe(422);
      expect((await author.post(POSTS).send({ kind: 'CAR', body: 'x' })).status).toBe(422);
      expect((await post('ROOM', { side: 'BOTH' })).status).toBe(422);
      expect((await post('ROOM', { title: 'a'.repeat(121) })).status).toBe(422);
      expect((await post('ROOM', { place: 'a'.repeat(101) })).status).toBe(422);
      expect((await post('ROOM', { body: 'a'.repeat(2001) })).status).toBe(422);
      for (const field of ['title', 'body', 'place'])
        expect([field, (await post('ROOM', { [field]: 'a\u0000b' })).status]).toEqual([field, 422]);
    });

    it('từ thô tục trong tiêu đề, nội dung, nơi: chặn lúc đăng và lúc sửa', async () => {
      const { id } = await make('ROOM');
      for (const field of ['title', 'body', 'place']) {
        expect([field, (await post('ROOM', { [field]: 'vcl luôn' })).status]).toEqual([field, 422]);
        expect([field, (await edit(id, { [field]: 'vcl luôn' })).status]).toEqual([field, 422]);
      }
    });

    it('môn mình không học vẫn chọn được, môn không có → 422', async () => {
      const lecturer = await f.user({ role: 'LECTURER' });
      const { courseId } = await f.section({ lecturerId: lecturer.id });
      expect((await make('TUTOR', { courseId })).course).toEqual({
        id: courseId,
        code: expect.any(String),
        name: expect.any(String),
      });
      const { id } = await make('TUTOR');
      for (const wrong of [NIL, 'a\u0000b', 5]) {
        expect((await post('TUTOR', { courseId: wrong })).status).toBe(422);
        expect((await edit(id, { courseId: wrong })).status).toBe(422);
      }
      expect((await edit(id, { courseId })).body.course.id).toBe(courseId);
    });

    it('ngày mất tính theo giờ Việt Nam: 00:30 ngày 25 thì "hôm nay" là ngày 25', async () => {
      ctx.clock.set('2026-12-24T17:30:00Z');
      author = await loginAs(ctx, 'a@demo.test');
      const made = await make('LOST_FOUND', { happenedOn: '2026-12-25' });
      expect((await get(made.id, await loginAs(ctx, 'b@demo.test'))).body.happenedOn).toBe('2026-12-25');
      for (const happenedOn of ['2026-12-26', '2026-02-30', '25/12/2026', '0000-01-01', 20261225])
        expect([happenedOn, (await post('LOST_FOUND', { happenedOn })).status]).toEqual([happenedOn, 422]);
    });
  });

  describe('danh sách', () => {
    it('từng mục riêng, mới nhất trước, phân trang không lặp', async () => {
      const rooms: string[] = [];
      for (let i = 0; i < 3; i++) {
        ctx.clock.advance(1000);
        rooms.unshift((await make('ROOM', { title: `Phòng ${i}` })).id);
      }
      await make('JOB');
      expect(await idsIn('ROOM')).toEqual(rooms);
      const first = (await viewer.get(`${POSTS}?kind=ROOM&limit=2`)).body;
      const second = (await viewer.get(`${POSTS}?kind=ROOM&limit=2&cursor=${first.nextCursor}`)).body;
      expect([...first.items, ...second.items].map((p: CommunityPostDto) => p.id)).toEqual(rooms);
      expect(second.nextCursor).toBeNull();
    });

    it('thiếu mục, mục lạ, mục lặp, con trỏ hỏng → 422', async () => {
      for (const query of ['', '?kind=CAR', '?kind=ROOM&kind=JOB', '?kind=ROOM&cursor=xx'])
        expect([query, (await viewer.get(POSTS + query)).status]).toEqual([query, 422]);
    });
  });

  describe('sửa', () => {
    it('đổi một ô thì ghi editedAt; giữ giờ đăng và các ô không gửi', async () => {
      const made = await make('ROOM');
      ctx.clock.advance(60_000);
      const res = await edit(made.id, { price: 2_600_000 });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...made, price: 2_600_000, editedAt: '2026-12-08T03:01:00.000Z' });
      expect((await get(made.id)).body.price).toBe(2_600_000);
    });

    it('lưu mà không đổi gì, kể cả gửi lại đủ mọi ô như form, thì editedAt giữ nguyên', async () => {
      const lost = await make('LOST_FOUND');
      const form = (p: CommunityPostDto) => ({
        kind: p.kind,
        side: p.side,
        title: p.title,
        body: p.body,
        courseId: p.course?.id ?? null,
        price: p.price,
        payUnit: p.payUnit,
        place: p.place,
        happenedOn: p.happenedOn,
      });
      expect((await edit(lost.id, {})).body.editedAt).toBeNull();
      expect((await edit(lost.id, form(lost))).body).toEqual(lost);
      ctx.clock.advance(60_000);
      const edited = (await edit(lost.id, { place: 'Căng tin' })).body;
      ctx.clock.advance(60_000);
      expect((await edit(lost.id, form(edited))).body.editedAt).toBe(edited.editedAt);
    });

    it('gửi null là xóa ô: bỏ lương thì bỏ cả đơn vị, ô bắt buộc thì không bỏ được', async () => {
      const job = await make('JOB', { price: 25_000, payUnit: 'HOUR', place: 'Cầu Giấy' });
      expect((await edit(job.id, { price: null })).status).toBe(422);
      expect((await edit(job.id, { price: null, payUnit: null, place: null })).body).toMatchObject({
        price: null,
        payUnit: null,
        place: null,
      });
      expect((await edit(job.id, { title: null })).status).toBe(422);
    });

    it('người khác, kể cả kiểm duyệt viên → 403; đổi mục → 422; bài không có → 404', async () => {
      const { id } = await make('ROOM');
      expect((await edit(id, { body: 'Sửa trộm' }, viewer)).status).toBe(403);
      expect((await edit(id, { body: 'Sửa trộm' }, mod)).status).toBe(403);
      const moved = await edit(id, { kind: 'ROOMMATE' });
      expect([moved.status, moved.body.message]).toEqual([
        422,
        'Không đổi được mục của bài đã đăng. Hãy đăng bài mới ở mục đúng.',
      ]);
      expect((await edit(NIL, { body: 'x' })).status).toBe(404);
      expect((await get(id)).body).toMatchObject({ kind: 'ROOM', body: 'Gần trường', editedAt: null });
    });

    it('bài cũ còn thiếu ô bắt buộc → 422, điền đủ → 200 và giữ giờ đăng', async () => {
      const { id } = await legacyRoom();
      expect((await get(id)).body).toMatchObject({ side: null, price: null, place: null });
      const full = { side: 'OFFER', place: 'Đống Đa', price: 2_000_000 };
      for (const missing of Object.keys(full))
        expect([missing, (await edit(id, { ...full, [missing]: undefined })).status]).toEqual([missing, 422]);
      expect((await edit(id, full)).body).toMatchObject({ ...full, createdAt: '2026-11-01T00:00:00.000Z' });
    });

    it('hai lần sửa hai ô khác nhau cùng lúc: còn cả hai, chữ tìm khớp', async () => {
      const { id } = await make('ROOM');
      const done = await whileLocked(ctx.prisma, 'CommunityPost', id, [
        () => edit(id, { title: 'Phòng tầng hai' }).then((r) => r.status),
        () => edit(id, { place: 'Hà Đông' }).then((r) => r.status),
      ]);
      expect(done).toEqual([200, 200]);
      const row = await ctx.prisma.communityPost.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({ title: 'Phòng tầng hai', place: 'Hà Đông' });
      expect(row.search).toBe(toSearch('Phòng tầng hai Hà Đông Gần trường'));
    });

    it('sửa đúng lúc bài bị xóa → 404, bài vẫn là đã xóa', async () => {
      const { id } = await make('ROOM');
      const [status] = await whileLocked(
        ctx.prisma,
        'CommunityPost',
        id,
        [() => edit(id, { title: 'Muộn rồi' }).then((r) => r.status)],
        (tx) => tx.communityPost.update({ where: { id }, data: { hiddenAt: ctx.clock.now() } }),
      );
      expect(status).toBe(404);
      expect(await ctx.prisma.communityPost.findUnique({ where: { id } })).toMatchObject({
        title: 'Phòng khép kín',
        hiddenAt: expect.any(Date),
      });
    });
  });

  it('bị hạn chế đăng bài: đăng, sửa → 403, xóa → 200', async () => {
    const { id } = await make('ROOM');
    await restrictPosting();
    expect((await post('ROOM')).status).toBe(403);
    expect((await edit(id, { body: 'x' })).status).toBe(403);
    expect((await remove(id)).status).toBe(200);
  });

  describe('xóa', () => {
    const audits = () => ctx.prisma.auditLog.findMany({ where: { targetType: 'CommunityPost' } });

    it('tác giả tự xóa: không ghi nhật ký, xóa lần nữa → 404; người khác → 403', async () => {
      const { id } = await make('JOB');
      expect((await remove(id, viewer)).status).toBe(403);
      expect((await remove(id)).status).toBe(200);
      expect((await get(id)).status).toBe(404);
      expect(await idsIn('JOB')).toEqual([]);
      expect((await remove(id)).status).toBe(404);
      expect((await remove(NIL)).status).toBe(404);
      expect(await audits()).toEqual([]);
    });

    it('kiểm duyệt viên xóa: có nhật ký', async () => {
      const { id } = await make('JOB');
      expect((await remove(id, mod)).status).toBe(200);
      expect(await audits()).toMatchObject([{ action: 'community_post.hide', actorId: ids.mod, targetId: id }]);
    });

    it('hai kiểm duyệt viên cùng xóa: một dòng nhật ký', async () => {
      const { id } = await make('JOB');
      await f.user({ email: 'admin@demo.test', role: 'ADMIN' });
      const admin = await loginAs(ctx, 'admin@demo.test');
      await whileLocked(ctx.prisma, 'CommunityPost', id, [
        () => remove(id, mod).then((r) => r.status),
        () => remove(id, admin).then((r) => r.status),
      ]);
      expect((await get(id)).status).toBe(404);
      expect(await audits()).toHaveLength(1);
    });
  });

  describe.each(['tác giả chặn người xem', 'người xem chặn tác giả'])('%s', (direction) => {
    it.each(['người thường', 'kiểm duyệt viên'])('%s không thấy và không làm gì được với bài', async (who) => {
      const [agent, viewerId] = who === 'người thường' ? [viewer, ids.viewer] : [mod, ids.mod];
      const { id } = await make('ROOM');
      expect(await idsIn('ROOM', agent)).toEqual([id]);
      const [blockerId, blockedId] =
        direction === 'tác giả chặn người xem' ? [ids.author, viewerId] : [viewerId, ids.author];
      await ctx.prisma.block.create({ data: { blockerId, blockedId } });
      expect(await idsIn('ROOM', agent)).toEqual([]);
      const statuses = {
        get: (await get(id, agent)).status,
        patch: (await edit(id, { body: 'x' }, agent)).status,
        delete: (await remove(id, agent)).status,
        contact: (await contact(id, agent)).status,
        report: (await report('CLASSIFIED', id, agent)).status,
      };
      expect(statuses).toEqual({ get: 404, patch: 404, delete: 404, contact: 404, report: 404 });
      expect((await get(id, author)).status).toBe(200);
    });
  });

  describe('liên hệ', () => {
    it('tác giả tắt nhận tin: người xem bài vẫn nhắn được tin đầu tiên, nhắn thẳng thì vẫn bị từ chối', async () => {
      await ctx.prisma.user.update({ where: { id: ids.author }, data: { messagePolicy: 'NOBODY' } });
      const { id } = await make('ROOM');
      const direct = () => viewer.post('/api/conversations/direct').send({ userId: ids.author });
      expect((await direct()).status).toBe(403);
      const res = await contact(id);
      expect(res.status).toBe(200);
      expect(res.body.type).toBe('DIRECT');
      const sent = await viewer
        .post(`/api/conversations/${res.body.id}/messages`)
        .send({ clientId: randomUUID(), body: 'Phòng còn không bạn?' });
      expect(sent.status).toBe(201);
      expect((await direct()).status).toBe(403);
    });

    it('người đăng bị khóa tài khoản → 404 nói rõ lý do, không tạo hội thoại', async () => {
      const { id } = await make('ROOM');
      await ctx.prisma.user.update({ where: { id: ids.author }, data: { status: 'LOCKED' } });
      const res = await contact(id);
      expect([res.status, res.body.message]).toEqual([
        404,
        'Người đăng hiện không dùng được tài khoản, nên bạn chưa nhắn được.',
      ]);
      expect(await ctx.prisma.conversation.count()).toBe(0);
    });

    it('hai bài của cùng một người mở cùng một hội thoại; tự liên hệ → 422; bài không có → 404', async () => {
      const [a, b] = [await make('ROOM'), await make('TUTOR')];
      expect((await contact(a.id)).body.id).toBe((await contact(b.id)).body.id);
      expect((await contact(a.id, author)).status).toBe(422);
      expect((await contact(NIL)).status).toBe(404);
    });
  });

  describe('báo cáo', () => {
    it.each(['TUTOR', 'ROOM'] as const)('%s: ẩn qua báo cáo rồi bỏ ẩn', async (kind) => {
      const { id } = await make(kind);
      const made = await report(communityReportType(kind), id);
      expect(made.status).toBe(201);
      expect(made.body.target).toMatchObject({ authorId: ids.author, authorName: 'An', hidden: false });
      expect(made.body.target.summary).toContain(VALID[kind].body);
      const act = (action: string) => mod.post(`/api/moderation/reports/${made.body.id}/${action}`).send({});
      expect((await act('hide')).status).toBeLessThan(300);
      expect((await get(id)).status).toBe(404);
      expect((await get(id, author)).status).toBe(404);
      expect((await contact(id)).status).toBe(404);
      expect(await idsIn(kind)).toEqual([]);
      expect((await report(communityReportType(kind), id)).status).toBe(404);
      expect((await act('unhide')).status).toBeLessThan(300);
      expect((await get(id)).status).toBe(200);
      const log = await ctx.prisma.auditLog.findMany({ where: { targetType: 'CommunityPost', targetId: id } });
      expect(log.map((l) => l.action).sort()).toEqual(['community_post.hide', 'community_post.unhide']);
    });

    describe('tác giả đã tự xóa thì không bỏ ẩn được', () => {
      const act = (reportId: string, action: string) =>
        mod.post(`/api/moderation/reports/${reportId}/${action}`).send({});
      const row = (id: string) => ctx.prisma.communityPost.findUniqueOrThrow({ where: { id } });
      const hiddenByAuthor = { hiddenAt: expect.any(Date), deletedAt: expect.any(Date) };
      async function expectStaysDeleted(id: string, reportId: string) {
        expect(await row(id)).toMatchObject(hiddenByAuthor);
        const before = await ctx.prisma.report.findUniqueOrThrow({ where: { id: reportId } });
        expect(before.status).toBe('RESOLVED');
        const res = await act(reportId, 'unhide');
        expect([res.status, res.body.message]).toEqual([409, 'Tác giả đã xóa bài này nên không bỏ ẩn được.']);
        expect(await row(id)).toMatchObject(hiddenByAuthor);
        expect(await ctx.prisma.report.findUnique({ where: { id: reportId } })).toEqual(before);
        expect(await ctx.prisma.auditLog.count({ where: { action: 'community_post.unhide' } })).toBe(0);
        expect((await get(id)).status).toBe(404);
      }

      it.each(['TUTOR', 'ROOM'] as const)('%s: xóa trước, kiểm duyệt viên ẩn sau', async (kind) => {
        const { id } = await make(kind);
        const { id: reportId } = (await report(communityReportType(kind), id)).body;
        expect((await remove(id)).status).toBe(200);
        expect((await act(reportId, 'hide')).status).toBe(200);
        await expectStaysDeleted(id, reportId);
      });

      it('kiểm duyệt viên ẩn trước, tác giả xóa sau; xóa lần nữa → 404', async () => {
        const { id } = await make('ROOM');
        const { id: reportId } = (await report('CLASSIFIED', id)).body;
        await act(reportId, 'hide');
        expect((await row(id)).deletedAt).toBeNull();
        expect((await remove(id)).status).toBe(200);
        expect((await remove(id)).status).toBe(404);
        await expectStaysDeleted(id, reportId);
      });

      it('tác giả xóa đúng lúc kiểm duyệt viên vừa ẩn', async () => {
        const { id } = await make('ROOM');
        const { id: reportId } = (await report('CLASSIFIED', id)).body;
        const statuses = await whileLocked(ctx.prisma, 'CommunityPost', id, [
          () => act(reportId, 'hide').then((r) => r.status),
          () => remove(id).then((r) => r.status),
        ]);
        expect(statuses).toEqual([200, 200]);
        await expectStaysDeleted(id, reportId);
      });

      it('bỏ ẩn đúng lúc tác giả vừa xóa → 409, bài vẫn là đã xóa', async () => {
        const { id } = await make('ROOM');
        const { id: reportId } = (await report('CLASSIFIED', id)).body;
        await act(reportId, 'hide');
        const [status] = await whileLocked(
          ctx.prisma,
          'CommunityPost',
          id,
          [() => act(reportId, 'unhide').then((r) => r.status)],
          (tx) => tx.communityPost.update({ where: { id }, data: { deletedAt: ctx.clock.now() } }),
        );
        expect(status).toBe(409);
        await expectStaysDeleted(id, reportId);
      });

      it('kiểm duyệt viên xóa bằng nút Xóa thì không tính là tác giả xóa, bỏ ẩn được', async () => {
        const { id } = await make('ROOM');
        const { id: reportId } = (await report('CLASSIFIED', id)).body;
        await remove(id, mod);
        expect((await row(id)).deletedAt).toBeNull();
        await act(reportId, 'hide');
        expect((await act(reportId, 'unhide')).status).toBe(200);
        expect((await get(id)).status).toBe(200);
      });
    });

    it('tóm tắt có cả nơi, dù tiêu đề và nội dung dài', async () => {
      const [title, place] = ['t'.repeat(120), 'n'.repeat(100)];
      const { id } = await make('ROOM', { title, place, body: 'b'.repeat(2000) });
      const { summary } = (await report('CLASSIFIED', id)).body.target;
      expect(summary).toBe(`${title}, ${place}: ${'b'.repeat(200)}…`);
    });

    it('ký tự \\u0000 trong lý do hoặc mã nội dung → 422', async () => {
      const { id } = await make('ROOM');
      const send = (change: Input) =>
        viewer.post('/api/reports').send({ targetType: 'CLASSIFIED', targetId: id, reason: 'Vi phạm', ...change });
      expect((await send({ reason: 'a\u0000b' })).status).toBe(422);
      expect((await send({ targetId: 'a\u0000b' })).status).toBe(422);
      expect((await send({})).status).toBe(201);
    });

    it('sai loại so với mục → 404; bài của mình → 422', async () => {
      const [tutor, room] = [await make('TUTOR'), await make('ROOM')];
      expect((await report('CLASSIFIED', tutor.id)).status).toBe(404);
      expect((await report('STUDY_POST', room.id)).status).toBe(404);
      expect((await report('STUDY_POST', tutor.id, author)).status).toBe(422);
      expect((await report('CLASSIFIED', room.id, author)).status).toBe(422);
      expect(await ctx.prisma.report.count()).toBe(0);
    });
  });
});
