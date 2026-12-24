import { toSearch, type AnswerDto, type QuestionDto } from '@utt/shared';
import type { Queue } from 'bullmq';
import { NOTIFICATIONS_QUEUE } from '../src/config/queues';
import { MembershipService } from '../src/services/chat/membership.service';
import { PushProcessor } from '../src/services/notifications/push.processor';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const NIL = '00000000-0000-4000-8000-000000000000';

type Agent = ReturnType<Ctx['http']>;
const PEOPLE = {
  an: { email: 'sv1@demo.test', name: 'Lê An' },
  binh: { email: 'sv2@demo.test', name: 'Trần Bình', studentCode: 'SV0002' },
  chi: { email: 'sv3@demo.test', name: 'Phạm Chi' },
  gv: { email: 'gv@demo.test', name: 'Cô Giang', role: 'LECTURER' },
  gvKhac: { email: 'gv2@demo.test', name: 'Thầy Khôi', role: 'LECTURER' },
  mod: { email: 'mod@demo.test', name: 'Kiểm Duyệt', role: 'MODERATOR' },
} as const;
type Who = keyof typeof PEOPLE;

/** Ngoài bảng tin và hội nhóm: hỏi đáp, kinh nghiệm môn, tìm người, Chợ, thông báo, và hạn chế của chính mình. */
describe('chặn nhau: hỏi đáp, tìm người, Chợ, thông báo', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let queue: Queue;
  const as = {} as Record<Who, Agent>;
  const ids = {} as Record<Who, string>;
  let courseId: string;
  let sectionId: string;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    queue = ctx.app.get(NOTIFICATIONS_QUEUE);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    await queue.obliterate({ force: true });
    ctx.push.sent = [];
    for (const [who, person] of Object.entries(PEOPLE) as [Who, (typeof PEOPLE)[Who]][]) {
      ids[who] = (await f.user(person)).id;
      as[who] = await loginAs(ctx, person.email);
    }
    const section = await f.section({ lecturerId: ids.gv });
    await f.section({ lecturerId: ids.gvKhac });
    ({ id: sectionId, courseId } = section);
    for (const who of ['an', 'binh', 'chi'] as const) await f.enroll(ids[who], sectionId);
  });

  // ---------- dựng dữ liệu ----------

  /** `way` nhìn từ phía `a`: `a` chặn `b`, hoặc `a` bị `b` chặn. */
  type Way = 'chặn' | 'bị chặn';
  const ends = (way: Way, a: Who, b: Who): [Who, Who] => (way === 'chặn' ? [a, b] : [b, a]);
  const block = async (way: Way, a: Who, b: Who) => {
    const [from, to] = ends(way, a, b);
    await as[from].post('/api/blocks').send({ userId: ids[to] }).expect(201);
  };
  const unblock = async (way: Way, a: Who, b: Who) => {
    const [from, to] = ends(way, a, b);
    await as[from].delete(`/api/blocks/${ids[to]}`).expect(200);
  };

  let tick = 0;
  const nextTime = () => new Date(Date.UTC(2026, 11, 1) + ++tick * 1000);
  const ask = async (who: Who) =>
    (
      await ctx.prisma.question.create({
        data: { courseId, authorId: ids[who], title: `Hỏi của ${who}`, body: 'Giúp với', createdAt: nextTime() },
      })
    ).id;
  const reply = async (who: Who, questionId: string) =>
    (
      await ctx.prisma.answer.create({
        data: { questionId, authorId: ids[who], body: `Đáp của ${who}`, createdAt: nextTime() },
      })
    ).id;
  const report = (who: Who, targetType: string, targetId: string) =>
    as[who].post('/api/reports').send({ targetType, targetId, reason: 'Xem lại' });

  type Requests = (id: string) => Record<string, () => PromiseLike<{ status: number; body: unknown }>>;
  /** Mọi yêu cầu đều trả 404, nội dung giống hệt khi thay mã thật bằng mã chưa từng có. */
  async function expectGone(requests: Requests, id: string) {
    const run = async (target: string) => {
      const out: Record<string, { status: number; body: unknown }> = {};
      for (const [name, request] of Object.entries(requests(target))) {
        const { status, body } = await request();
        out[name] = { status, body };
      }
      return out;
    };
    const got = await run(id);
    for (const [name, { status }] of Object.entries(got)) expect([name, status]).toEqual([name, 404]);
    expect(got).toEqual(await run(NIL));
  }
  const questionPaths =
    (who: Who): Requests =>
    (id) => ({
      open: () => as[who].get(`/api/questions/${id}`),
      answer: () => as[who].post(`/api/questions/${id}/answers`).send({ body: 'Trả lời' }),
      remove: () => as[who].delete(`/api/questions/${id}`),
      report: () => report(who, 'QUESTION', id),
    });
  const answerPaths =
    (who: Who): Requests =>
    (id) => ({
      accept: () => as[who].post(`/api/answers/${id}/accept`),
      remove: () => as[who].delete(`/api/answers/${id}`),
      report: () => report(who, 'ANSWER', id),
    });

  const questions = async (who: Who): Promise<QuestionDto[]> =>
    (await as[who].get(`/api/courses/${courseId}/questions`).expect(200)).body.items;
  /** Câu hỏi nhìn từ danh sách và từ trang chi tiết phải nói cùng một điều. */
  async function look(who: Who, id: string) {
    const { answers, canAccept: _, ...detail } = (await as[who].get(`/api/questions/${id}`).expect(200)).body;
    expect((await questions(who)).find((q) => q.id === id)).toEqual(detail);
    expect(detail.answerCount).toBe(answers.length);
    return {
      answers: (answers as AnswerDto[]).map((a) => a.id),
      acceptedAnswerId: detail.acceptedAnswerId as string | null,
      acceptedHidden: detail.acceptedHidden as boolean,
    };
  }

  const notes = async (who: Who, type: string) =>
    (await ctx.prisma.notification.findMany({ where: { userId: ids[who], type } })).map(
      (n) => n.payload as { title: string; count?: number },
    );

  // ---------- hỏi đáp, kinh nghiệm môn ----------

  describe.each<Way>(['chặn', 'bị chặn'])('hỏi đáp và kinh nghiệm môn, An %s Bình', (way) => {
    it('không thấy câu hỏi, câu trả lời của nhau; số đếm khớp; bỏ chặn thì hiện lại', async () => {
      const mine = await ask('an');
      const theirs = await ask('binh');
      const shared = await ask('chi');
      const [a, b, c] = [await reply('an', shared), await reply('binh', shared), await reply('chi', shared)];
      await as.chi.post(`/api/answers/${b}/accept`).expect(201);
      await block(way, 'an', 'binh');

      expect((await questions('an')).map((q) => q.id)).toEqual([shared, mine]);
      expect((await questions('binh')).map((q) => q.id)).toEqual([shared, theirs]);
      expect(await look('an', shared)).toEqual({ answers: [a, c], acceptedAnswerId: null, acceptedHidden: true });
      expect(await look('binh', shared)).toEqual({ answers: [b, c], acceptedAnswerId: b, acceptedHidden: false });
      expect(await look('chi', shared)).toEqual({ answers: [a, b, c], acceptedAnswerId: b, acceptedHidden: false });
      await expectGone(questionPaths('an'), theirs);
      await expectGone(questionPaths('binh'), mine);
      await expectGone(answerPaths('an'), b);
      await expectGone(answerPaths('binh'), a);

      await unblock(way, 'an', 'binh');
      expect(await questions('an')).toHaveLength(3);
      expect(await look('an', shared)).toEqual({ answers: [a, b, c], acceptedAnswerId: b, acceptedHidden: false });
    });

    it('đã chọn câu trả lời của người kia: hiện là không xem được, vẫn chọn được câu khác', async () => {
      const mine = await ask('an');
      const [b, c] = [await reply('binh', mine), await reply('chi', mine)];
      await as.an.post(`/api/answers/${b}/accept`).expect(201);
      await block(way, 'an', 'binh');
      expect(await look('an', mine)).toEqual({ answers: [c], acceptedAnswerId: null, acceptedHidden: true });
      // Câu trả lời của chính Bình nằm dưới câu hỏi Bình không mở được nữa, câu của Chi ở đó cũng vậy.
      for (const id of [b, c]) await expectGone(answerPaths('binh'), id);
      await as.an.post(`/api/answers/${c}/accept`).expect(201);
      expect(await look('an', mine)).toEqual({ answers: [c], acceptedAnswerId: c, acceptedHidden: false });
    });

    it('giảng viên của môn thấy hết và ai cũng thấy; giảng viên môn khác thì không', async () => {
      const mine = await ask('an');
      const byGv = await ask('gv');
      const byOther = await ask('gvKhac');
      const answers = { gv: await reply('gv', mine), gvKhac: await reply('gvKhac', mine) };
      await reply('an', byGv);
      await block(way, 'an', 'gv');
      await block(way, 'an', 'gvKhac');

      expect((await questions('an')).map((q) => q.id)).toEqual([byGv, mine]);
      expect((await questions('gv')).map((q) => q.id)).toEqual([byOther, byGv, mine]);
      expect((await questions('gvKhac')).map((q) => q.id)).toEqual([byOther, byGv]);
      expect((await look('an', mine)).answers).toEqual([answers.gv]);
      expect((await look('gv', mine)).answers).toEqual([answers.gv, answers.gvKhac]);
      expect((await look('gvKhac', byGv)).answers).toEqual([]);
      await expectGone(questionPaths('an'), byOther);
      await expectGone(questionPaths('gvKhac'), mine);
      await as.gv.post(`/api/answers/${answers.gvKhac}/accept`).expect(201);
      expect((await look('an', mine)).acceptedHidden).toBe(true);
      await report('gv', 'QUESTION', mine).expect(201);

      // Thầy cô của môn trả lời thì vẫn báo cho người hỏi.
      await as.gv.post(`/api/questions/${mine}/answers`).send({ body: 'Xem lại chương 2' }).expect(201);
      expect(await notes('an', 'question.answered')).toHaveLength(1);
    });

    it('kinh nghiệm môn theo cùng quy tắc, kể cả với kiểm duyệt viên khi lướt', async () => {
      const review = async (who: Who) =>
        (
          await ctx.prisma.courseReview.create({
            data: { courseId, userId: ids[who], body: 'Chăm làm bài', difficulty: 3, createdAt: nextTime() },
          })
        ).id;
      const [a, b, g] = [await review('an'), await review('binh'), await review('gv')];
      const listed = async (who: Who) =>
        (await as[who].get(`/api/courses/${courseId}/reviews`).expect(200)).body.items.map((r: { id: string }) => r.id);
      const paths =
        (who: Who): Requests =>
        (id) => ({
          remove: () => as[who].delete(`/api/reviews/${id}`),
          report: () => report(who, 'COURSE_REVIEW', id),
        });
      for (const other of ['binh', 'gv', 'mod'] as const) await block(way, 'an', other);
      expect(await listed('an')).toEqual([g, a]);
      expect(await listed('binh')).toEqual([g, b]);
      expect(await listed('gv')).toEqual([g, b, a]);
      expect(await listed('chi')).toEqual([g, b, a]);
      expect(await listed('mod')).toEqual([g, b]);
      await expectGone(paths('an'), b);
      await expectGone(paths('mod'), a);
      const byChi = await report('chi', 'COURSE_REVIEW', a).expect(201);
      await as.mod.post(`/api/moderation/reports/${byChi.body.id}/hide`).send({}).expect(200);
      expect(await listed('chi')).toEqual([g, b]);
    });
  });

  it('câu trả lời được chọn đã bị xóa: cũng báo là không xem được', async () => {
    const mine = await ask('an');
    const b = await reply('binh', mine);
    await as.an.post(`/api/answers/${b}/accept`).expect(201);
    await as.binh.delete(`/api/answers/${b}`).expect(200);
    expect(await look('an', mine)).toEqual({ answers: [], acceptedAnswerId: null, acceptedHidden: true });
  });

  // ---------- tìm người và việc của lớp ----------

  it.each<Way>(['chặn', 'bị chặn'])('An %s Bình: tìm người không ra nhau, việc của lớp vẫn đủ', async (way) => {
    const department = await ctx.prisma.department.create({ data: { code: 'KTX', name: 'Khoa Kiến Trúc' } });
    await ctx.prisma.user.updateMany({
      where: { id: { in: [ids.an, ids.binh, ids.chi] } },
      data: { departmentId: department.id },
    });
    await ctx.app.get(MembershipService).syncSectionMembers(sectionId);
    const chat = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId, type: 'SECTION' } });
    await as.binh.post(`/api/conversations/${chat.id}/messages`).send({ clientId: 'c1', body: 'Chào lớp' }).expect(201);
    const { course } = await ctx.prisma.classSection.findUniqueOrThrow({
      where: { id: sectionId },
      include: { course: true },
    });
    const find = async (who: Who, q: string): Promise<string[]> =>
      (await as[who].get(`/api/search/people?q=${encodeURIComponent(q)}`).expect(200)).body.items.map(
        (p: { id: string }) => p.id,
      );
    const terms = ['Trần Bình', 'SV0002', 'kiến trúc', course.code];
    const found = (who: Who) => Promise.all(terms.map(async (q) => [q, (await find(who, q)).includes(ids.binh)]));
    const all = (yes: boolean) => terms.map((q) => [q, yes]);
    expect(await found('an')).toEqual(all(true));
    await block(way, 'an', 'binh');
    expect(await found('an')).toEqual(all(false));
    expect(await found('chi')).toEqual(all(true));
    expect(await find('binh', 'Lê An')).toEqual([]);

    expect((await as.an.get(`/api/sections/${sectionId}/members`).expect(200)).text).toContain(ids.binh);
    const messages = await as.an.get(`/api/conversations/${chat.id}/messages`).expect(200);
    expect(messages.body.items.map((m: { body: string }) => m.body)).toEqual(['Chào lớp']);
  });

  // ---------- Chợ ----------

  describe.each<Way>(['chặn', 'bị chặn'])('Chợ, người mua An %s người bán Bình', (way) => {
    let listingId: string;
    let photoId: string;
    beforeEach(async () => {
      photoId = (await as.binh.post('/api/uploads').attach('file', PNG, 'a.png')).body.id;
      const listing = { title: 'Giáo trình Giải tích', price: 50000, category: 'Giáo trình', photoIds: [photoId] };
      listingId = (await as.binh.post('/api/market/listings').send(listing).expect(201)).body.id;
      for (const who of ['an', 'chi'] as const) {
        const { id } = (await as[who].post(`/api/market/listings/${listingId}/contact`).expect(200)).body;
        const text = { clientId: `m-${who}`, body: 'Mình muốn mua' };
        await as[who].post(`/api/conversations/${id}/messages`).send(text).expect(201);
      }
    });
    const listingPaths =
      (who: Who): Requests =>
      (id) => ({
        open: () => as[who].get(`/api/market/listings/${id}`),
        contact: () => as[who].post(`/api/market/listings/${id}/contact`),
        review: () => as[who].post(`/api/market/listings/${id}/review`).send({ stars: 5 }),
        edit: () => as[who].patch(`/api/market/listings/${id}`).send({ price: 1 }),
        remove: () => as[who].delete(`/api/market/listings/${id}`),
        sold: () => as[who].post(`/api/market/listings/${id}/sold`).send({}),
        reopen: () => as[who].post(`/api/market/listings/${id}/reopen`),
        buyers: () => as[who].get(`/api/market/listings/${id}/buyer-candidates`),
        report: () => report(who, 'LISTING', id),
      });
    const photoPaths =
      (who: Who): Requests =>
      (id) => ({
        content: () => as[who].get(`/api/attachments/${id}/content`),
        url: () => as[who].get(`/api/attachments/${id}/url`),
      });
    const buyers = async () =>
      (await as.binh.get(`/api/market/listings/${listingId}/buyer-candidates`).expect(200)).body.items.map(
        (u: { id: string }) => u.id,
      );
    const sell = (buyerId: string) => as.binh.post(`/api/market/listings/${listingId}/sold`).send({ buyerId });

    it('tin đang bán: link và ảnh đều không mở được; người bán không chọn được người mua đó', async () => {
      expect((await buyers()).sort()).toEqual([ids.an, ids.chi].sort());
      await block(way, 'an', 'binh');
      await expectGone(listingPaths('an'), listingId);
      await expectGone(photoPaths('an'), photoId);
      await as.chi.get(`/api/market/listings/${listingId}`).expect(200);
      await as.chi.get(`/api/attachments/${photoId}/content`).expect(200);
      expect(await buyers()).toEqual([ids.chi]);
      const refused = await sell(ids.an);
      expect(refused.status).toBe(422);
      expect(refused.body).toEqual((await sell(ids.gv)).body); // như người chưa từng nhắn
      await sell(ids.chi).expect(200);

      await unblock(way, 'an', 'binh');
      await as.an.get(`/api/market/listings/${listingId}`).expect(200);
    });

    it('giao dịch đã xong: người mua vẫn mở được tin, ảnh, đánh giá và báo cáo; người bán vẫn quản lý được', async () => {
      await sell(ids.an).expect(200);
      await block(way, 'an', 'binh');
      const opened = await as.an.get(`/api/market/listings/${listingId}`).expect(200);
      expect(opened.body).toMatchObject({ status: 'SOLD', buyerId: ids.an, canReview: true });
      await as.an.get(`/api/attachments/${photoId}/content`).expect(200);
      await as.an.post(`/api/market/listings/${listingId}/contact`).expect(403);
      await as.an.post(`/api/market/listings/${listingId}/review`).send({ stars: 2 }).expect(201);
      await report('an', 'LISTING', listingId).expect(201);
      const seen = await as.binh.get(`/api/market/listings/${listingId}`).expect(200);
      expect(seen.body).toMatchObject({ buyerId: ids.an, reviewStars: 2 });
    });

    it('người bán mở bán lại sau khi chặn nhau: giao dịch không còn, tin lại ẩn với người từng mua', async () => {
      await sell(ids.an).expect(200);
      await block(way, 'an', 'binh');
      await as.binh.post(`/api/market/listings/${listingId}/reopen`).expect(200);
      await expectGone(listingPaths('an'), listingId);
      await expectGone(photoPaths('an'), photoId);
    });
  });

  // ---------- thông báo ----------

  describe.each<Way>(['chặn', 'bị chặn'])('thông báo, An %s Bình', (way) => {
    const jobsOf = async (who: Who) =>
      (await queue.getJobs(['waiting', 'delayed', 'active'])).filter((j) => j.data.userId === ids[who]);
    /** Xử lý mọi job đang chờ như worker làm; trả tiêu đề đã đẩy ra máy. */
    const run = async (who: Who) => {
      for (const job of await jobsOf(who)) {
        await ctx.app.get(PushProcessor).process(job as never);
        await job.remove();
      }
      return ctx.push.sent.splice(0).map((s) => JSON.parse(s.payload).title);
    };
    const subscribe = (who: Who) =>
      ctx.prisma.pushSubscription.create({
        data: { userId: ids[who], endpoint: 'https://push.example/1', p256dh: 'p', auth: 'a' },
      });
    async function makeGroup(binh: 'MEMBER' | 'DEPUTY', data: object = {}) {
      const members = [
        { userId: ids.chi, role: 'LEADER' as const, status: 'ACTIVE' as const },
        { userId: ids.an, status: 'ACTIVE' as const },
        { userId: ids.binh, role: binh, status: 'ACTIVE' as const, notify: 'ALL' as const },
      ];
      const name = 'Nhóm Chung';
      const row = { name, nameSearch: toSearch(name), ...data, members: { create: members } };
      return (await ctx.prisma.socialGroup.create({ data: row })).id;
    }
    const post = (who: Who, groupId: string) =>
      as[who].post(`/api/groups/${groupId}/posts`).send({ topic: 'LIFE', body: 'Bài mới' }).expect(201);

    it('bình luận, cảm xúc dưới bài của trang và bài ghim: không báo người đăng đang chặn nhau', async () => {
      const page = await ctx.prisma.page.create({ data: { name: 'CLB', kind: 'CLUB' } });
      const groupId = await makeGroup('MEMBER');
      const base = { authorId: ids.binh, topic: 'LIFE', body: 'Bài' };
      const ofPage = await ctx.prisma.post.create({ data: { ...base, pageId: page.id } });
      const pinned = await ctx.prisma.post.create({ data: { ...base, groupId, pinnedAt: new Date() } });
      const interact = async (who: Who) => {
        for (const { id } of [ofPage, pinned]) {
          await as[who].post(`/api/posts/${id}/comments`).send({ body: 'Hay' }).expect(201);
          await as[who].post(`/api/posts/${id}/react`).send({ kind: 'LIKE' });
        }
      };
      await as.an.post(`/api/posts/${ofPage.id}/comments`).send({ body: 'Trước khi chặn' }).expect(201);
      await block(way, 'an', 'binh');
      await interact('an');
      expect(await notes('binh', 'post.commented')).toHaveLength(1); // cái có từ trước vẫn còn
      expect(await notes('binh', 'post.reacted')).toHaveLength(0);
      await interact('chi');
      expect(await notes('binh', 'post.commented')).toHaveLength(3);
      expect(await notes('binh', 'post.reacted')).toHaveLength(2);
    });

    it('bài mới trong nhóm: không ghi, không cộng dồn; cái đã có từ trước để nguyên', async () => {
      const groupId = await makeGroup('MEMBER');
      await post('an', groupId);
      await block(way, 'an', 'binh');
      await post('an', groupId);
      expect(await notes('binh', 'group.post_new')).toEqual([
        expect.objectContaining({ count: 1, title: 'Lê An đăng bài trong Nhóm Chung' }),
      ]);
      await post('chi', groupId);
      expect(await notes('binh', 'group.post_new')).toEqual([
        expect.objectContaining({ count: 2, title: 'Nhóm Chung có 2 bài mới' }),
      ]);
      await ctx.prisma.notification.deleteMany();
      await post('an', groupId);
      expect(await notes('binh', 'group.post_new')).toEqual([]);
    });

    it('chặn nhau lúc thông báo đang chờ đẩy: không đẩy; đã cộng dồn thì vẫn đẩy vì không nêu tên ai', async () => {
      const groupId = await makeGroup('MEMBER');
      await subscribe('binh');
      const mine = (await as.binh.post('/api/posts').send({ topic: 'LIFE', body: 'Bài của Bình' })).body.id;
      await as.an.post(`/api/posts/${mine}/comments`).send({ body: 'Hay' }).expect(201);
      await post('an', groupId);
      expect(await jobsOf('binh')).toHaveLength(2);
      await block(way, 'an', 'binh');
      expect(await run('binh')).toEqual([]);

      await ctx.prisma.notification.deleteMany();
      await unblock(way, 'an', 'binh');
      await post('chi', groupId);
      await post('an', groupId);
      await block(way, 'an', 'binh');
      expect(await run('binh')).toEqual(['Nhóm Chung có 2 bài mới']);
    });

    it('việc quản lý nhóm vẫn tới tay người quản lý đang chặn nhau với người gửi', async () => {
      const groupId = await makeGroup('DEPUTY', { approvePosts: true, visibility: 'PRIVATE' });
      await subscribe('binh');
      await block(way, 'an', 'binh');
      await post('an', groupId);
      expect(await notes('binh', 'group.post_pending')).toHaveLength(1);
      expect(await notes('binh', 'group.post_new')).toHaveLength(0);
      await as.an.delete(`/api/groups/${groupId}/join`).send({ status: 'ACTIVE' }).expect(200);
      await as.an.post(`/api/groups/${groupId}/join`).expect(200);
      expect(await notes('binh', 'group.requested')).toHaveLength(1);
      expect(await run('binh')).toHaveLength(2);
      await as.binh.post(`/api/groups/${groupId}/members/${ids.an}/approve`).expect(200);
      expect(await notes('an', 'group.approved')).toHaveLength(1);
    });

    it('câu trả lời của người thường thì không báo; tin ở kênh lớp vẫn báo', async () => {
      await ctx.app.get(MembershipService).syncSectionMembers(sectionId);
      const channel = await ctx.prisma.conversation.findFirstOrThrow({ where: { sectionId, type: 'ANNOUNCEMENT' } });
      await block(way, 'an', 'gv');
      // Thầy cô của môn đọc được câu trả lời, nhưng không bị báo từ người đang chặn nhau với mình.
      const question = await ask('gv');
      await as.an.post(`/api/questions/${question}/answers`).send({ body: 'Em nghĩ là 5' }).expect(201);
      expect(await notes('gv', 'question.answered')).toHaveLength(0);
      await as.chi.post(`/api/questions/${question}/answers`).send({ body: 'Em nghĩ là 6' }).expect(201);
      expect(await notes('gv', 'question.answered')).toHaveLength(1);
      const text = { clientId: 'tb1', body: 'Mai nghỉ học' };
      await as.gv.post(`/api/conversations/${channel.id}/messages`).send(text).expect(201);
      for (let i = 0; i < 50 && (await notes('an', 'announcement.new')).length === 0; i++)
        await new Promise((done) => setTimeout(done, 20));
      expect(await notes('an', 'announcement.new')).toHaveLength(1);
    });
  });

  // ---------- danh sách của chính mình ----------

  it('danh sách người đã chặn có ảnh đại diện', async () => {
    const photo = (await as.binh.post('/api/uploads').attach('file', PNG, 'a.png')).body.id;
    await as.binh.patch('/api/me/profile').send({ avatarId: photo }).expect(200);
    await block('chặn', 'an', 'binh');
    await block('chặn', 'an', 'chi');
    const { items } = (await as.an.get('/api/blocks').expect(200)).body;
    expect(items).toHaveLength(2);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: ids.binh, avatarUrl: `/api/attachments/${photo}/content` }),
        expect.objectContaining({ userId: ids.chi, avatarUrl: null }),
      ]),
    );
  });

  it('GET /me/restrictions: chỉ của mình, còn hiệu lực, mỗi việc một dòng tới ngày xa nhất, không lộ người xử lý', async () => {
    const at = (hours: number) => new Date(ctx.clock.now().getTime() + hours * 3_600_000);
    const mine = async () => (await as.an.get('/api/me/restrictions').expect(200)).body;
    expect(await mine()).toEqual({ items: [] });
    await ctx.prisma.restriction.createMany({
      data: [
        { userId: ids.an, feature: 'POST', until: at(72) },
        { userId: ids.an, feature: 'POST', until: at(24) },
        { userId: ids.an, feature: 'SELL', until: at(-1) },
        { userId: ids.binh, feature: 'CHAT', until: at(24) },
      ],
    });
    const chat = { feature: 'CHAT', until: at(24).toISOString() };
    const posting = { feature: 'POST', until: at(72).toISOString() };
    await as.mod
      .post('/api/moderation/restrictions')
      .send({ userId: ids.an, ...chat })
      .expect(201);
    expect(await mine()).toEqual({ items: [posting, chat] });
    const all: { id: string; feature: string }[] = (
      await as.mod.get(`/api/moderation/restrictions?userId=${ids.an}`).expect(200)
    ).body.items;
    for (const r of all.filter((x) => x.feature === 'POST'))
      await as.mod.delete(`/api/moderation/restrictions/${r.id}`).expect(200);
    expect(await mine()).toEqual({ items: [chat] });
    expect((await ctx.http().get('/api/me/restrictions')).status).toBe(401);
  });
});
