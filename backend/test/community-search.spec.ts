import { COMMUNITY_PRICE_MAX, type CommunityKind, type CommunityPostDto } from '@utt/shared';
import { encodeCursor } from '../src/utils/pagination';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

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

describe('tìm và lọc bài Cộng đồng', () => {
  let ctx: Ctx;
  let author: Agent;
  let viewer: Agent;
  let ids: { author: string; viewer: string };
  let math: { id: string; code: string; name: string };
  let physics: { id: string; code: string; name: string };

  beforeAll(async () => {
    ctx = await bootApp();
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.clock.set('2026-12-08T03:00:00Z');
    const f = makeFactories(ctx.prisma);
    ids = {
      author: (await f.user({ email: 'a@demo.test' })).id,
      viewer: (await f.user({ email: 'b@demo.test' })).id,
    };
    const department = await ctx.prisma.department.create({ data: { code: 'KHCB', name: 'Khoa học cơ bản' } });
    const course = (code: string, name: string) =>
      ctx.prisma.course.create({
        data: { code, name, departmentId: department.id },
        select: { id: true, code: true, name: true },
      });
    physics = await course('VL_100%', 'Vật lý đại cương');
    math = await course('GT101', 'Giải tích 1');
    author = await loginAs(ctx, 'a@demo.test');
    viewer = await loginAs(ctx, 'b@demo.test');
  });

  /** Mỗi bài sau đăng muộn hơn bài trước một giây. */
  async function make(kind: CommunityKind, change: Input = {}, agent = author): Promise<string> {
    ctx.clock.advance(1000);
    const res = await agent.post(POSTS).send({ kind, ...VALID[kind], ...change });
    expect([res.status, res.body.message]).toEqual([201, undefined]);
    return res.body.id;
  }
  const list = (kind: string, query: Record<string, unknown> = {}, agent = viewer) =>
    agent.get(POSTS).query({ kind, ...query });
  async function found(kind: string, query: Record<string, unknown> = {}, agent = viewer): Promise<string[]> {
    const res = await list(kind, query, agent);
    expect([res.status, res.body.message]).toEqual([200, undefined]);
    return res.body.items.map((p: CommunityPostDto) => p.id);
  }
  const done = (id: string) => ctx.prisma.communityPost.update({ where: { id }, data: { doneAt: ctx.clock.now() } });
  const hide = (id: string) => ctx.prisma.communityPost.update({ where: { id }, data: { hiddenAt: ctx.clock.now() } });
  const block = (blockerId: string, blockedId: string) => ctx.prisma.block.create({ data: { blockerId, blockedId } });

  describe('tìm chữ', () => {
    it('không cần dấu; tìm trong tiêu đề, nội dung và nơi; chỉ trong mục đang mở; mới nhất trước', async () => {
      const place = await make('ROOM', { place: 'Đống Đa' });
      const title = await make('ROOM', { title: 'Phòng ĐỐNG ĐA giá tốt' });
      const body = await make('ROOM', { body: 'Cách Đống  Đa 5 phút' });
      await make('ROOM');
      await make('ROOMMATE', { place: 'Đống Đa' });
      const lost = await make('LOST_FOUND', { place: 'Thư viện' });
      const job = await make('JOB', { place: 'Đống Đa' });
      for (const q of ['dong da', 'Đống Đa', '  ĐỐNG   ĐA ', 'Đống Đa'.normalize('NFD')])
        expect([q, await found('ROOM', { q })]).toEqual([q, [body, title, place]]);
      expect(await found('LOST_FOUND', { q: 'thu vien' })).toEqual([lost]);
      expect(await found('JOB', { q: 'dong da' })).toEqual([job]);
      expect(await found('ROOM', { q: 'ha dong' })).toEqual([]);
    });

    it('nhiều từ: bài phải có đủ mọi từ, ở ô nào và theo thứ tự nào cũng được', async () => {
      const both = await make('ROOM');
      await make('ROOM', { place: 'Hà Đông' });
      await make('ROOM', { title: 'Nhà nguyên căn' });
      for (const q of ['phòng cầu giấy', 'giay  phong cau', 'phong phong giay'])
        expect([q, await found('ROOM', { q })]).toEqual([q, [both]]);
      expect(await found('ROOM', { q: 'phong 100%' })).toEqual([]);
      expect(await found('ROOM', { q: 'phong _' })).toEqual([]);
    });

    it('bỏ dấu câu và ký tự vô hình ở hai đầu mỗi từ, giữ nguyên bên trong từ', async () => {
      const room = await make('ROOM', { place: 'Hà Đông', body: 'Giá 2.5tr' });
      const other = await make('ROOM', { place: 'Đống Đa', body: 'Giá 2x5tr' });
      for (const q of [
        'phòng khép, hà đông',
        '"khép kín" (hà đông)',
        "“khép kín” ‘hà’ 'đông'!",
        'hà\u200b \u2060đông\u3164',
        'phòng; hà: đông. kín?',
        'hà , đông \u200b.',
        'phòng - hà đông',
        'khép,phòng;hà đông',
        'phòng – khép… / hà —đông',
        '2.5tr',
        '(2.5tr),',
      ])
        expect([q, await found('ROOM', { q })]).toEqual([q, [room]]);
      for (const q of [',', '"" ... ?!', '\u200b.'])
        expect([q, await found('ROOM', { q })]).toEqual([q, [other, room]]);
      expect(await found('ROOM', { q: '%, phòng' })).toEqual([]);
    });

    it('dấu phẩy trong số không tách từ', async () => {
      const id = await make('ROOM', { body: 'Giá 2,5tr' });
      await make('ROOM', { body: 'Cọc 2 tháng, 5tr' });
      expect(await found('ROOM', { q: 'phòng, 2,5tr' })).toEqual([id]);
    });

    it('%, _ và \\ là chữ thường, không phải ký tự đại diện', async () => {
      await make('STUDY_BUDDY', { body: 'Góp 100 nghìn' });
      const percent = await make('STUDY_BUDDY', { body: 'Đi học 100% buổi' });
      const underscore = await make('STUDY_BUDDY', { body: 'Nhóm toan_1' });
      await make('STUDY_BUDDY', { body: 'Nhóm toanA1' });
      const slash = await make('STUDY_BUDDY', { body: 'Ổ C:\\hoc' });
      expect(await found('STUDY_BUDDY', { q: '100%' })).toEqual([percent]);
      expect(await found('STUDY_BUDDY', { q: 'toan_1' })).toEqual([underscore]);
      expect(await found('STUDY_BUDDY', { q: 'c:\\hoc' })).toEqual([slash]);
    });

    it('sửa nơi rồi thì chữ mới ra, chữ cũ không ra', async () => {
      const id = await make('ROOM', { place: 'Đống Đa' });
      expect((await author.patch(`${POSTS}/${id}`).send({ place: 'Hà Đông' })).status).toBe(200);
      expect(await found('ROOM', { q: 'ha dong' })).toEqual([id]);
      expect(await found('ROOM', { q: 'dong da' })).toEqual([]);
    });
  });

  describe('lọc', () => {
    it('bên đăng: đúng bên, không ra bài cũ thiếu bên đăng', async () => {
      const offer = await make('ROOM');
      const seek = await make('ROOM', { side: 'SEEK', price: null });
      const legacy = await ctx.prisma.communityPost.create({
        data: { authorId: ids.author, kind: 'ROOM', title: 'Cũ', body: 'x', search: 'cu x', createdAt: new Date(0) },
      });
      expect(await found('ROOM', { side: 'OFFER' })).toEqual([offer]);
      expect(await found('ROOM', { side: 'SEEK' })).toEqual([seek]);
      expect(await found('ROOM')).toEqual([seek, offer, legacy.id]);
    });

    it.each(['ROOM', 'ROOMMATE'] as const)(
      'giá ở %s: tính cả hai đầu, bài không ghi giá thì không ra',
      async (kind) => {
        const two = await make(kind, { price: 2_000_000 });
        const wanted = await make(kind, { side: 'SEEK', price: 2_500_000 });
        const three = await make(kind, { price: 3_000_000 });
        const unpriced = await make(kind, { side: 'SEEK', price: null });
        expect(await found(kind, { priceFrom: 2_000_000, priceTo: 3_000_000 })).toEqual([three, wanted, two]);
        expect(await found(kind, { priceFrom: 2_000_001, priceTo: 2_999_999 })).toEqual([wanted]);
        expect(await found(kind, { priceFrom: 2_500_000 })).toEqual([three, wanted]);
        expect(await found(kind, { priceTo: 2_500_000 })).toEqual([wanted, two]);
        expect(await found(kind, { priceFrom: 3_000_000, priceTo: 3_000_000 })).toEqual([three]);
        expect(await found(kind, { priceFrom: 0, priceTo: COMMUNITY_PRICE_MAX })).toEqual([three, wanted, two]);
        expect(await found(kind, { priceTo: 0 })).toEqual([]);
        expect(await found(kind)).toEqual([unpriced, three, wanted, two]);
      },
    );

    it('môn: chỉ bài của môn đó; môn không tồn tại thì danh sách rỗng', async () => {
      const inMath = await make('TUTOR', { courseId: math.id });
      await make('TUTOR', { courseId: physics.id });
      await make('TUTOR');
      await make('STUDY_BUDDY', { courseId: math.id });
      expect(await found('TUTOR', { courseId: math.id })).toEqual([inMath]);
      expect(await found('TUTOR', { courseId: NIL })).toEqual([]);
    });

    it('để trống hay chỉ có dấu cách thì coi như không lọc', async () => {
      const room = await make('ROOM');
      for (const blank of ['', '  '])
        expect(
          await found('ROOM', { q: blank, side: blank, priceFrom: blank, priceTo: blank, courseId: blank }),
        ).toEqual([room]);
      expect((await list('')).status).toBe(422);
    });

    it('vừa tìm vừa lọc: không ra bài ẩn, bài đã xong, bài của người chặn nhau', async () => {
      const query = { q: 'dong da', side: 'OFFER', priceFrom: 1_000_000, priceTo: 3_000_000 };
      const open = await make('ROOM', { place: 'Đống Đa' });
      await hide(await make('ROOM', { place: 'Đống Đa' }));
      await done(await make('ROOM', { place: 'Đống Đa' }));
      await make('ROOM', { place: 'Đống Đa', price: 3_000_001 });
      await make('ROOM', { place: 'Đống Đa', side: 'SEEK' });
      expect(await found('ROOM', query)).toEqual([open]);
      expect(await found('ROOM', query, author)).toEqual([open]);
      for (const [a, b] of [
        [ids.author, ids.viewer],
        [ids.viewer, ids.author],
      ]) {
        await block(a, b);
        expect(await found('ROOM', query)).toEqual([]);
        await ctx.prisma.block.deleteMany();
      }
    });

    it('bài đã xong rời danh sách nhưng vẫn mở được bằng link', async () => {
      const id = await make('JOB');
      await done(id);
      expect(await found('JOB')).toEqual([]);
      expect((await viewer.get(`${POSTS}/${id}`)).body.doneAt).toBe(ctx.clock.now().toISOString());
    });

    it('phân trang khi đang tìm và lọc: không lặp, không sót, kể cả bài đăng cùng lúc', async () => {
      const wanted: string[] = [];
      for (let i = 0; i < 7; i++) {
        if (i !== 3) ctx.clock.advance(1000);
        const res = await author.post(POSTS).send({ kind: 'ROOM', ...VALID.ROOM, place: 'Đống Đa' });
        wanted.push(res.body.id);
        await author.post(POSTS).send({ kind: 'ROOM', ...VALID.ROOM, place: 'Hà Đông' });
      }
      const query = { q: 'dong da', side: 'OFFER', priceFrom: 2_000_000, limit: 2 };
      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const { body } = await list('ROOM', { ...query, cursor });
        seen.push(...body.items.map((p: CommunityPostDto) => p.id));
        cursor = body.nextCursor ?? undefined;
        pages++;
      } while (cursor && pages < 10);
      expect(pages).toBe(4);
      expect([...seen].sort()).toEqual([...wanted].sort());
      expect(new Set(seen).size).toBe(7);
      expect(await found('ROOM', { q: 'dong da' })).toEqual(seen);
    });
  });

  it.each([
    'kind=ROOM&priceFrom=3000000&priceTo=2000000',
    'kind=JOB&priceFrom=1000',
    'kind=LOST_FOUND&priceTo=1000',
    'kind=STUDY_BUDDY&priceTo=1000',
    'kind=STUDY_BUDDY&side=OFFER',
    `kind=ROOM&courseId=${NIL}`,
    `kind=JOB&courseId=${NIL}`,
    'kind=ROOM&side=BOTH',
    'q=phong',
    'kind=ABC',
    'kind=ROOM&kind=JOB',
    'kind=ROOM&q=a&q=b',
    'kind=ROOM&side=OFFER&side=SEEK',
    `kind=TUTOR&courseId=${NIL}&courseId=${NIL}`,
    'kind=ROOM&cursor=a&cursor=b',
    'kind=ROOM&priceFrom=1&priceFrom=2',
    'kind=ROOM&q=%00',
    'kind=TUTOR&courseId=%00',
    `kind=ROOM&cursor=${encodeCursor({ createdAt: new Date('0000-01-01T00:00:00Z'), id: 'x' })}`,
    `kind=ROOM&q=${'a'.repeat(101)}`,
    'kind=ROOM&priceFrom=abc',
    'kind=ROOM&priceFrom=2.5',
    'kind=ROOM&priceFrom=-1',
    'kind=ROOM&priceTo=1e10',
    'kind=ROOM&priceTo=2000000001',
    'kind=ROOM&priceTo=99999999999999999999',
  ])('?%s → 422', async (query) => {
    const res = await viewer.get(`${POSTS}?${query}`);
    expect([res.status, res.body.code]).toEqual([422, 'VALIDATION']);
  });

  it('giá lọc sai thì nói rõ khoảng nhận được', async () => {
    const messageOf = async (query: Input) => (await list('ROOM', query)).body.message;
    const range = 'phải từ 0 đến 2.000.000.000 đồng, không có số lẻ.';
    expect(await messageOf({ priceFrom: '2.5' })).toBe(`Ô "Giá từ" ${range}`);
    expect(await messageOf({ priceTo: 'abc' })).toBe(`Ô "Giá đến" ${range}`);
    expect(await messageOf({ priceFrom: 2, priceTo: 1 })).toBe('Ô "Giá từ" không được lớn hơn ô "Giá đến".');
  });

  it('chữ tìm chỉ gồm ký tự vô hình thì coi như để trống', async () => {
    const id = await make('ROOM');
    expect(await found('ROOM', { q: '\u200b\u3164' })).toEqual([id]);
  });

  it('chữ tìm đúng 100 ký tự thì nhận', async () => {
    expect(await found('ROOM', { q: 'a'.repeat(100) })).toEqual([]);
  });

  describe('môn đang có bài', () => {
    const courses = async (kind: string, agent = viewer) =>
      (await agent.get('/api/community/courses').query({ kind })).body.items;

    it('đúng mục, xếp theo mã, mỗi môn một lần', async () => {
      await make('TUTOR', { courseId: physics.id });
      await make('TUTOR', { courseId: math.id });
      await make('TUTOR', { courseId: math.id });
      await make('STUDY_BUDDY', { courseId: physics.id });
      expect(await courses('TUTOR')).toEqual([math, physics]);
      expect(await courses('STUDY_BUDDY')).toEqual([physics]);
    });

    it('không có môn chỉ thuộc bài ẩn, bài đã xong hay bài của người chặn nhau', async () => {
      const first = await make('TUTOR', { courseId: math.id });
      await done(await make('TUTOR', { courseId: physics.id }));
      expect(await courses('TUTOR')).toEqual([math]);
      await block(ids.viewer, ids.author);
      expect(await courses('TUTOR')).toEqual([]);
      expect(await courses('TUTOR', author)).toEqual([math]);
      await ctx.prisma.block.deleteMany();
      await hide(first);
      expect(await courses('TUTOR')).toEqual([]);
    });

    it('mục không có môn, thiếu mục, mục lạ → 422', async () => {
      for (const query of ['', '?kind=ROOM', '?kind=JOB', '?kind=ABC', '?kind=TUTOR&kind=TUTOR'])
        expect([query, (await viewer.get(`/api/community/courses${query}`)).status]).toEqual([query, 422]);
    });
  });

  describe('GET /courses', () => {
    const search = async (query: Record<string, unknown> = {}) => {
      const res = await viewer.get('/api/courses').query(query);
      expect(res.status).toBe(200);
      return res.body.items;
    };

    it('tìm theo mã hoặc tên, không dấu, ra cả môn mình không học', async () => {
      for (const q of ['giai tich', 'Giải Tích', 'gt10']) expect([q, await search({ q })]).toEqual([q, [math]]);
      expect(await search({ q: 'dai cuong' })).toEqual([physics]);
      expect(await search({ q: 'khong co' })).toEqual([]);
    });

    it('% và _ là chữ thường', async () => {
      expect(await search({ q: '%' })).toEqual([physics]);
      expect(await search({ q: '_' })).toEqual([physics]);
      expect(await search({ q: 'g_101' })).toEqual([]);
    });

    it('để trống thì 20 môn đầu theo mã; nhiều kết quả cũng chỉ 20', async () => {
      const { departmentId } = await ctx.prisma.course.findUniqueOrThrow({ where: { id: math.id } });
      const code = (i: number) => `A${String(i).padStart(2, '0')}`;
      await ctx.prisma.course.createMany({
        data: Array.from({ length: 22 }, (_, i) => ({ code: code(21 - i), name: 'Tự chọn', departmentId })),
      });
      const first20 = Array.from({ length: 20 }, (_, i) => code(i));
      for (const query of [{}, { q: ' ' }, { q: 'tu chon' }])
        expect((await search(query)).map((c: { code: string }) => c.code)).toEqual(first20);
    });

    it('chữ tìm lặp, quá dài, có \\u0000 → 422; xem một môn theo mã vẫn như cũ; chưa đăng nhập → 401', async () => {
      for (const query of ['q=a&q=b', `q=${'a'.repeat(101)}`, 'q=%00'])
        expect([query, (await viewer.get(`/api/courses?${query}`)).status]).toEqual([query, 422]);
      expect((await viewer.get(`/api/courses/${math.id}`)).body).toEqual(math);
      expect((await viewer.get(`/api/courses/${NIL}`)).status).toBe(404);
      expect((await ctx.http().get('/api/courses')).status).toBe(401);
    });
  });
});
