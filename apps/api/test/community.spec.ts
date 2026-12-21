import { EventEmitter2 } from '@nestjs/event-emitter';
import { LEARNING_EVENTS, MARKET_EVENTS } from '@utt/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoardService } from '../src/community/board.service';
import { PointsService } from '../src/community/points.service';
import { DocumentsService } from '../src/documents/documents.service';
import { LearningService } from '../src/learning/learning.service';
import { ModerationService } from '../src/moderation/moderation.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PDF = readFileSync(join(__dirname, 'fixtures', 'small.pdf'));
const NIL = '00000000-0000-4000-8000-000000000000';

describe('community: điểm uy tín, huy hiệu, bạn học, rao vặt', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let points: PointsService;
  let board: BoardService;
  let docs: DocumentsService;
  let events: EventEmitter2;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    points = ctx.app.get(PointsService);
    board = ctx.app.get(BoardService);
    docs = ctx.app.get(DocumentsService);
    events = ctx.app.get(EventEmitter2);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  /** Bộ xử lý sự kiện chạy nền: chờ tới khi điều kiện đúng. */
  async function eventually<T>(fn: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
    let v = await fn();
    for (let i = 0; i < 40 && !ok(v); i++) {
      await new Promise((r) => setTimeout(r, 50));
      v = await fn();
    }
    return v;
  }
  const total = async (userId: string) => (await points.getBadges(userId)).points;

  it('cùng reason và sourceId chỉ cộng một lần', async () => {
    const u = await f.user();
    const other = await f.user();
    await points.awardPoints(u.id, 'ANSWER_ACCEPTED', 'a1', 5);
    await points.awardPoints(u.id, 'ANSWER_ACCEPTED', 'a1', 5);
    await Promise.all([points.awardPoints(u.id, 'ANSWER_ACCEPTED', 'a1', 5), points.awardPoints(other.id, 'ANSWER_ACCEPTED', 'a1', 5)]);
    expect(await total(u.id)).toBe(5);
    expect(await total(other.id)).toBe(0);
    expect(await ctx.prisma.pointEntry.count()).toBe(1);
    await points.awardPoints(u.id, 'SELLER_REVIEWED', 'a1', 3); // reason khác thì cộng
    expect(await total(u.id)).toBe(8);
  });

  async function docSetup(raters = 3) {
    const lecturer = await f.user({ role: 'LECTURER' });
    const owner = await f.user({ email: 'chu@demo.test' });
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(owner.id, section.id);
    const students = [];
    for (let i = 0; i < raters; i++) {
      const s = await f.user({ email: `r${i}@demo.test` });
      await f.enroll(s.id, section.id);
      students.push(s);
    }
    const doc = await docs.uploadDocument(owner.id, { courseId: section.courseId, sectionId: section.id, title: 'Đề cương', visibility: 'COURSE' }, { buffer: PDF, originalname: 'a.pdf' });
    return { owner, students, doc };
  }

  it('tài liệu đủ 3 đánh giá TB ≥ 4 → +10 một lần; gỡ tài liệu → điểm bị trừ', async () => {
    const { owner, students, doc } = await docSetup();
    const rate = async (i: number, stars: number) => (await loginAs(ctx, `r${i}@demo.test`)).put(`/api/documents/${doc.id}/rating`).send({ stars });
    expect((await rate(0, 5)).status).toBe(200);
    expect((await rate(1, 4)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(await total(owner.id)).toBe(0); // mới 2 đánh giá
    expect((await rate(2, 4)).status).toBe(200); // TB 4.33
    expect(await eventually(() => total(owner.id), (v) => v === 10)).toBe(10);
    // đánh giá lại (hạ TB) không thu hồi, đánh giá thêm không cộng lần hai
    await rate(2, 1);
    await rate(0, 5);
    await new Promise((r) => setTimeout(r, 200));
    expect(await total(owner.id)).toBe(10);
    expect(students).toHaveLength(3);

    await docs.removeDocument(owner.id, doc.id);
    expect(await eventually(() => total(owner.id), (v) => v === 0)).toBe(0);
    expect(await ctx.prisma.pointEntry.count()).toBe(0);
  });

  it('3 đánh giá nhưng TB dưới 4 → không cộng', async () => {
    const { owner, doc } = await docSetup();
    for (const [i, s] of [5, 3, 3].entries()) {
      await (await loginAs(ctx, `r${i}@demo.test`)).put(`/api/documents/${doc.id}/rating`).send({ stars: s });
    }
    await new Promise((r) => setTimeout(r, 300));
    expect(await total(owner.id)).toBe(0);
  });

  it('tự đánh giá tài liệu của mình → 403', async () => {
    const { doc } = await docSetup();
    const agent = await loginAs(ctx, 'chu@demo.test');
    const res = await agent.put(`/api/documents/${doc.id}/rating`).send({ stars: 5 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(await ctx.prisma.documentRating.count()).toBe(0);
  });

  it('câu trả lời được chọn +5 (phát hai lần vẫn một lần); bán được 4–5 sao +3, dưới 4 sao không cộng', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const asker = await f.user();
    const answerer = await f.user();
    const section = await f.section({ lecturerId: lecturer.id });
    await f.enroll(asker.id, section.id);
    await f.enroll(answerer.id, section.id);
    const learning = ctx.app.get(LearningService);
    const q = await learning.askQuestion(asker.id, { courseId: section.courseId, title: 'Hỏi', body: 'Giúp với' });
    const a = await learning.answer(answerer.id, q.id, 'Trả lời');
    await learning.acceptAnswer(asker.id, a.id);
    events.emit(LEARNING_EVENTS.answerAccepted, { answerId: a.id, authorId: answerer.id }); // lặp do đua
    expect(await eventually(() => total(answerer.id), (v) => v >= 5)).toBe(5);
    await new Promise((r) => setTimeout(r, 200));
    expect(await total(answerer.id)).toBe(5);

    const seller = await f.user({ email: 'ban@demo.test' });
    const buyer = await f.user({ email: 'mua@demo.test' });
    const { MarketService } = await import('../src/market/market.service');
    const market = ctx.app.get(MarketService);
    const chat = ctx.app.get((await import('../src/chat/chat.service')).ChatService);
    const mk = async (stars: number) => {
      const l = await market.createListing(seller.id, { title: 'Hàng', price: 1000, category: 'Giáo trình', photoIds: [] });
      const conv = await market.contactSeller(buyer.id, l.id);
      await chat.sendMessage(buyer.id, { conversationId: conv.id, clientId: `cm-${l.id}`, body: 'Mua nhé' });
      await market.markSold(seller.id, l.id, buyer.id);
      await market.reviewSeller(buyer.id, l.id, stars);
      return l;
    };
    await mk(5);
    expect(await eventually(() => total(seller.id), (v) => v === 3)).toBe(3);
    await mk(4);
    expect(await eventually(() => total(seller.id), (v) => v === 6)).toBe(6);
    await mk(3);
    await new Promise((r) => setTimeout(r, 200));
    expect(await total(seller.id)).toBe(6);
    events.emit(MARKET_EVENTS.sellerReviewed, { listingId: NIL, sellerId: seller.id, stars: 2 });
    await new Promise((r) => setTimeout(r, 100));
    expect(await total(seller.id)).toBe(6);
  });

  it('20 điểm → BRONZE; 100 → SILVER; 300 → GOLD (mọi mốc đã đạt); 19 điểm chưa có huy hiệu', async () => {
    const u = await f.user();
    const check = async (p: number, badges: string[]) => {
      await ctx.prisma.pointEntry.deleteMany();
      await points.awardPoints(u.id, 'ANSWER_ACCEPTED', `s${p}`, p);
      expect(await points.getBadges(u.id)).toEqual({ points: p, badges });
    };
    await check(19, []);
    await check(20, ['BRONZE']);
    await check(100, ['BRONZE', 'SILVER']);
    await check(300, ['BRONZE', 'SILVER', 'GOLD']);
    expect(await points.getBadges((await f.user()).id)).toEqual({ points: 0, badges: [] });

    const viewer = await f.user({ email: 'xem@demo.test' });
    expect(viewer.id).toBeTruthy();
    const agent = await loginAs(ctx, 'xem@demo.test');
    const res = await agent.get(`/api/community/users/${u.id}/badges`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ points: 300, badges: ['BRONZE', 'SILVER', 'GOLD'] });
    expect((await agent.get(`/api/community/users/${NIL}/badges`)).status).toBe(404);
  });

  describe('bạn học, gia sư, rao vặt', () => {
    it('tạo, lọc theo loại và môn, phân trang con trỏ, tác giả sửa, người khác 403, tác giả xóa', async () => {
      const lecturer = await f.user({ role: 'LECTURER' });
      const a = await f.user({ email: 'a@demo.test', name: 'An' });
      const b = await f.user({ email: 'b@demo.test', name: 'Bình' });
      const sec = await f.section({ lecturerId: lecturer.id });
      ctx.clock.set('2026-12-01T00:00:00Z');
      const p1 = await board.createStudyPost(a.id, { kind: 'STUDY_BUDDY', courseId: sec.courseId, body: 'Tìm bạn học Giải tích' });
      ctx.clock.advance(1000);
      const p2 = await board.createStudyPost(a.id, { kind: 'TUTOR', body: 'Nhận dạy kèm' });
      ctx.clock.advance(1000);
      const p3 = await board.createStudyPost(a.id, { kind: 'STUDY_BUDDY', body: 'Tìm bạn ôn thi' });
      expect(p1.createdAt).toBe('2026-12-01T00:00:00.000Z');
      expect(p1.course?.id).toBe(sec.courseId);
      expect(p2.course).toBeNull();

      const all = await board.listStudyPosts(b.id, {});
      expect(all.items.map((x) => x.id)).toEqual([p3.id, p2.id, p1.id]);
      expect((await board.listStudyPosts(b.id, { kind: 'TUTOR' })).items.map((x) => x.id)).toEqual([p2.id]);
      expect((await board.listStudyPosts(b.id, { courseId: sec.courseId })).items.map((x) => x.id)).toEqual([p1.id]);
      const pg1 = await board.listStudyPosts(b.id, { limit: 2 });
      expect(pg1.items).toHaveLength(2);
      expect(pg1.nextCursor).toBeTruthy();
      expect((await board.listStudyPosts(b.id, { limit: 2, cursor: pg1.nextCursor! })).items.map((x) => x.id)).toEqual([p1.id]);
      await expect(board.listStudyPosts(b.id, { cursor: 'xx' })).rejects.toMatchObject({ status: 422 });
      await expect(board.listStudyPosts(b.id, { kind: 'ROOM' as never })).rejects.toMatchObject({ status: 422 });

      await expect(board.createStudyPost(a.id, { kind: 'STUDY_BUDDY', body: '  ' })).rejects.toMatchObject({ status: 422 });
      await expect(board.createStudyPost(a.id, { kind: 'JOB' as never, body: 'x' })).rejects.toMatchObject({ status: 422 });
      await expect(board.createStudyPost(a.id, { kind: 'TUTOR', courseId: NIL, body: 'x' })).rejects.toMatchObject({ status: 422 });

      await expect(board.updateStudyPost(b.id, p1.id, { body: 'Sửa trộm' })).rejects.toMatchObject({ status: 403 });
      const up = await board.updateStudyPost(a.id, p1.id, { body: 'Đã sửa' });
      expect(up.body).toBe('Đã sửa');
      await expect(board.deleteStudyPost(b.id, p1.id)).rejects.toMatchObject({ status: 403 });
      await board.deleteStudyPost(a.id, p1.id);
      expect((await board.listStudyPosts(b.id, {})).items.map((x) => x.id)).toEqual([p3.id, p2.id]);
      await expect(board.deleteStudyPost(a.id, p1.id)).rejects.toMatchObject({ status: 404 });
      await expect(board.updateStudyPost(a.id, NIL, { body: 'x' })).rejects.toMatchObject({ status: 404 });
    });

    it('rao vặt: bốn loại, lọc, MOD/ADMIN xóa có audit, người khác 403', async () => {
      const a = await f.user({ email: 'a@demo.test' });
      const b = await f.user({ email: 'b@demo.test' });
      const mod = await f.user({ role: 'MODERATOR', email: 'mod@demo.test' });
      for (const kind of ['ROOM', 'ROOMMATE', 'LOST_FOUND', 'JOB'] as const) {
        await board.createClassified(a.id, { kind, title: `Tin ${kind}`, body: 'Nội dung' });
      }
      expect((await board.listClassifieds(b.id, {})).items).toHaveLength(4);
      const rooms = await board.listClassifieds(b.id, { kind: 'ROOM' });
      expect(rooms.items.map((x) => x.kind)).toEqual(['ROOM']);
      await expect(board.createClassified(a.id, { kind: 'TUTOR' as never, title: 't', body: 'b' })).rejects.toMatchObject({ status: 422 });
      await expect(board.createClassified(a.id, { kind: 'ROOM', title: '', body: 'b' })).rejects.toMatchObject({ status: 422 });
      const item = rooms.items[0];
      expect((await board.updateClassified(a.id, item.id, { title: 'Phòng mới', body: 'Rẻ' })).title).toBe('Phòng mới');
      await expect(board.updateClassified(b.id, item.id, { title: 'x' })).rejects.toMatchObject({ status: 403 });
      await expect(board.deleteClassified(b.id, item.id)).rejects.toMatchObject({ status: 403 });
      await board.deleteClassified(mod.id, item.id);
      expect(await ctx.prisma.auditLog.count({ where: { action: 'classified.hide', actorId: mod.id } })).toBe(1);
      expect((await board.listClassifieds(b.id, { kind: 'ROOM' })).items).toHaveLength(0);
      const own = (await board.listClassifieds(b.id, { kind: 'JOB' })).items[0];
      await board.deleteClassified(a.id, own.id);
      expect(await ctx.prisma.auditLog.count({ where: { action: 'classified.hide' } })).toBe(1); // tác giả tự xóa không ghi audit
    });

    it('bị hạn chế POST → 403; người chặn nhau không thấy tin; liên hệ tôn trọng chặn và messagePolicy; HTTP hoạt động', async () => {
      const a = await f.user({ email: 'a@demo.test' });
      const b = await f.user({ email: 'b@demo.test' });
      const c = await f.user({ email: 'c@demo.test' });
      await ctx.prisma.restriction.create({ data: { userId: c.id, feature: 'POST', until: new Date(ctx.clock.now().getTime() + 3_600_000) } });
      await expect(board.createStudyPost(c.id, { kind: 'TUTOR', body: 'x' })).rejects.toMatchObject({ status: 403 });
      await expect(board.createClassified(c.id, { kind: 'JOB', title: 't', body: 'x' })).rejects.toMatchObject({ status: 403 });

      const sp = await board.createStudyPost(a.id, { kind: 'TUTOR', body: 'Dạy kèm' });
      const cl = await board.createClassified(a.id, { kind: 'ROOM', title: 'Phòng', body: 'Gần trường' });
      const conv = await board.contactStudyPost(b.id, sp.id);
      expect(conv.type).toBe('DIRECT');
      expect((await board.contactClassified(b.id, cl.id)).id).toBe(conv.id);
      await expect(board.contactStudyPost(a.id, sp.id)).rejects.toMatchObject({ status: 422 });

      await ctx.prisma.user.update({ where: { id: a.id }, data: { messagePolicy: 'NOBODY' } });
      await expect(board.contactStudyPost(c.id, sp.id)).rejects.toMatchObject({ status: 403 }); // chính sách nhắn tin (không bypass)

      await ctx.prisma.user.update({ where: { id: a.id }, data: { messagePolicy: 'EVERYONE' } });
      await ctx.prisma.block.create({ data: { blockerId: a.id, blockedId: b.id } });
      expect((await board.listStudyPosts(b.id, {})).items).toHaveLength(0);
      expect((await board.listClassifieds(b.id, {})).items).toHaveLength(0);
      await expect(board.contactClassified(b.id, cl.id)).rejects.toMatchObject({ status: 403 });
      await ctx.prisma.block.deleteMany();
      await ctx.prisma.block.create({ data: { blockerId: b.id, blockedId: a.id } });
      expect((await board.listStudyPosts(b.id, {})).items).toHaveLength(0);
      await ctx.prisma.block.deleteMany();

      const agent = await loginAs(ctx, 'b@demo.test');
      const made = await agent.post('/api/community/study-posts').send({ kind: 'STUDY_BUDDY', body: 'Qua HTTP' });
      expect(made.status).toBe(201);
      expect((await agent.get('/api/community/study-posts?kind=STUDY_BUDDY')).body.items).toHaveLength(1);
      expect((await agent.patch(`/api/community/study-posts/${made.body.id}`).send({ body: 'Sửa' })).body.body).toBe('Sửa');
      expect((await agent.post(`/api/community/classifieds`).send({ kind: 'JOB', title: 'Việc', body: 'Part-time' })).status).toBe(201);
      expect((await agent.get('/api/community/classifieds?kind=JOB')).body.items).toHaveLength(1);
      expect((await agent.post(`/api/community/classifieds/${cl.id}/contact`)).status).toBe(200);
      expect((await agent.delete(`/api/community/study-posts/${made.body.id}`)).status).toBe(200);
      expect((await agent.delete(`/api/community/study-posts/${NIL}`)).status).toBe(404);
    });

    it('báo cáo và ẩn qua kiểm duyệt: tin bị ẩn biến khỏi danh sách', async () => {
      const a = await f.user();
      const rep = await f.user();
      const mod = await f.user({ role: 'MODERATOR' });
      const mods = ctx.app.get(ModerationService);
      const sp = await board.createStudyPost(a.id, { kind: 'TUTOR', body: 'Xấu' });
      const cl = await board.createClassified(a.id, { kind: 'JOB', title: 'Xấu', body: 'Xấu' });
      const r1 = await mods.report(rep.id, 'STUDY_POST', sp.id, 'Vi phạm');
      const r2 = await mods.report(rep.id, 'CLASSIFIED', cl.id, 'Vi phạm');
      await mods.hideTarget(mod.id, r1.id);
      await mods.hideTarget(mod.id, r2.id);
      expect((await board.listStudyPosts(rep.id, {})).items).toHaveLength(0);
      expect((await board.listClassifieds(rep.id, {})).items).toHaveLength(0);
      await expect(board.contactStudyPost(rep.id, sp.id)).rejects.toMatchObject({ status: 404 });
      await expect(mods.report(rep.id, 'STUDY_POST', sp.id, 'Lại')).rejects.toMatchObject({ status: 404 });
      expect(await ctx.prisma.auditLog.count({ where: { action: { in: ['study_post.hide', 'classified.hide'] } } })).toBe(2);
    });
  });
});
