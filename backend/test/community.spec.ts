import { EventEmitter2 } from '@nestjs/event-emitter';
import { LEARNING_EVENTS, MARKET_EVENTS } from '@utt/shared';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MessagesService } from '../src/services/chat/messages.service';
import { PointsService } from '../src/services/community/points.service';
import { DocumentsService } from '../src/services/documents/documents.service';
import { QuestionsService } from '../src/services/learning/questions.service';
import { ListingsService } from '../src/services/market/listings.service';
import { SalesService } from '../src/services/market/sales.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PDF = readFileSync(join(__dirname, 'fixtures', 'small.pdf'));
const NIL = '00000000-0000-4000-8000-000000000000';

describe('community: điểm uy tín, huy hiệu', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let points: PointsService;
  let docs: DocumentsService;
  let events: EventEmitter2;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    points = ctx.app.get(PointsService);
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
    const questions = ctx.app.get(QuestionsService);
    const q = await questions.askQuestion(asker.id, { courseId: section.courseId, title: 'Hỏi', body: 'Giúp với' });
    const a = await questions.answer(answerer.id, q.id, 'Trả lời');
    await questions.acceptAnswer(asker.id, a.id);
    events.emit(LEARNING_EVENTS.answerAccepted, { answerId: a.id, authorId: answerer.id }); // lặp do đua
    expect(await eventually(() => total(answerer.id), (v) => v >= 5)).toBe(5);
    await new Promise((r) => setTimeout(r, 200));
    expect(await total(answerer.id)).toBe(5);

    const seller = await f.user({ email: 'ban@demo.test' });
    const buyer = await f.user({ email: 'mua@demo.test' });
    const listings = ctx.app.get(ListingsService);
    const sales = ctx.app.get(SalesService);
    const messages = ctx.app.get(MessagesService);
    const mk = async (stars: number) => {
      const l = await listings.createListing(seller.id, { title: 'Hàng', price: 1000, category: 'Giáo trình', photoIds: [] });
      const conv = await sales.contactSeller(buyer.id, l.id);
      await messages.sendMessage(buyer.id, { conversationId: conv.id, clientId: `cm-${l.id}`, body: 'Mua nhé' });
      await sales.markSold(seller.id, l.id, buyer.id);
      await sales.reviewSeller(buyer.id, l.id, stars);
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
});
