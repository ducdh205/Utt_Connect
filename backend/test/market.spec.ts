import { EventEmitter2 } from '@nestjs/event-emitter';
import { MARKET_EVENTS, type SellerReviewedEvent } from '@utt/shared';
import { MessagesService } from '../src/services/chat/messages.service';
import { ListingsService } from '../src/services/market/listings.service';
import { SalesService } from '../src/services/market/sales.service';
import { ReportsService } from '../src/services/moderation/reports.service';
import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const NIL = '00000000-0000-4000-8000-000000000000';

describe('market: chợ sinh viên', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  let sales: SalesService;
  let listings: ListingsService;
  let messages: MessagesService;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
    sales = ctx.app.get(SalesService);
    listings = ctx.app.get(ListingsService);
    messages = ctx.app.get(MessagesService);
  });
  afterAll(() => ctx.close());
  beforeEach(() => resetDb(ctx.prisma));

  let seq = 0;
  /** Người mua mở DM với người bán và nhắn một tin. */
  async function buyerMessages(buyerId: string, listingId: string) {
    const conv = await sales.contactSeller(buyerId, listingId);
    return messages.sendMessage(buyerId, { conversationId: conv.id, clientId: `mk-${++seq}`, body: 'Mình muốn mua' });
  }

  const base = { title: 'Giáo trình Giải tích 1', price: 50000, category: 'Giáo trình', photoIds: [] as string[] };

  it('đang học môn X → sách môn X đứng đầu suggestListings; loại tin của mình, tin bị chặn, tin đã bán, tin bị ẩn; tối đa 20', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const me = await f.user();
    const seller = await f.user();
    const blockedSeller = await f.user();
    const secX = await f.section({ lecturerId: lecturer.id });
    const secY = await f.section({ lecturerId: lecturer.id });
    await f.enroll(me.id, secX.id);
    await f.enroll(me.id, secY.id, { status: 'WITHDRAWN' });
    await ctx.prisma.block.create({ data: { blockerId: me.id, blockedId: blockedSeller.id } });

    ctx.clock.set('2026-12-01T00:00:00Z');
    const bookX = await listings.createListing(seller.id, { ...base, title: 'Sách môn X', courseId: secX.courseId });
    ctx.clock.set('2026-12-02T00:00:00Z');
    const other = await listings.createListing(seller.id, { ...base, title: 'Quạt mới' });
    ctx.clock.advance(1000);
    const bookY = await listings.createListing(seller.id, { ...base, title: 'Sách môn Y (đã rút)', courseId: secY.courseId });
    const mine = await listings.createListing(me.id, { ...base, title: 'Của tôi', courseId: secX.courseId });
    const fromBlocked = await listings.createListing(blockedSeller.id, { ...base, title: 'Của người bị chặn', courseId: secX.courseId });
    const sold = await listings.createListing(seller.id, { ...base, title: 'Đã bán', courseId: secX.courseId });
    await sales.markSold(seller.id, sold.id);
    const hidden = await listings.createListing(seller.id, { ...base, title: 'Bị ẩn', courseId: secX.courseId });
    await ctx.prisma.listing.update({ where: { id: hidden.id }, data: { hiddenAt: new Date() } });

    const list = await listings.suggestListings(me.id);
    const ids = list.map((l) => l.id);
    expect(ids[0]).toBe(bookX.id); // môn đang học đứng đầu dù cũ hơn
    expect(ids).toEqual([bookX.id, bookY.id, other.id]); // sau đó mới nhất trước
    for (const bad of [mine.id, fromBlocked.id, sold.id, hidden.id]) expect(ids).not.toContain(bad);

    // tối đa 20
    for (let i = 0; i < 25; i++) await listings.createListing(seller.id, { ...base, title: `Hàng ${i}` });
    expect((await listings.suggestListings(me.id)).length).toBe(20);
    expect((await listings.suggestListings(me.id))[0].id).toBe(bookX.id);

    // qua HTTP
    const agent = await loginAs(ctx, me.email);
    const res = await agent.get('/api/market/suggestions');
    expect(res.status).toBe(200);
    expect(res.body.items[0].id).toBe(bookX.id);
  });

  it('giảng viên của môn cũng được xếp sách môn đó lên đầu', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const seller = await f.user();
    const sec = await f.section({ lecturerId: lecturer.id });
    await listings.createListing(seller.id, { ...base, title: 'Khác' });
    ctx.clock.advance(1000);
    const book = await listings.createListing(seller.id, { ...base, title: 'Sách', courseId: sec.courseId });
    ctx.clock.advance(1000);
    await listings.createListing(seller.id, { ...base, title: 'Mới nhất' });
    expect((await listings.suggestListings(lecturer.id))[0].id).toBe(book.id);
  });

  it('không phải buyerId mà đánh giá → 403; đánh giá lần hai → 409; sao ngoài 1–5 → 422; phát seller.reviewed', async () => {
    const seller = await f.user();
    const buyer = await f.user();
    const other = await f.user();
    const l = await listings.createListing(seller.id, base);

    // chưa bán → người lạ/buyer đều không đánh giá được
    await expect(sales.reviewSeller(buyer.id, l.id, 5)).rejects.toMatchObject({ status: 403 });
    await expect(sales.markSold(other.id, l.id, buyer.id)).rejects.toMatchObject({ status: 403 }); // chỉ người bán
    await buyerMessages(buyer.id, l.id);
    await sales.markSold(seller.id, l.id, buyer.id);
    await expect(sales.markSold(seller.id, l.id, buyer.id)).rejects.toMatchObject({ status: 409 });

    const events: SellerReviewedEvent[] = [];
    const on = (e: SellerReviewedEvent) => events.push(e);
    ctx.app.get(EventEmitter2).on(MARKET_EVENTS.sellerReviewed, on);
    try {
      await expect(sales.reviewSeller(other.id, l.id, 5)).rejects.toMatchObject({ status: 403 });
      await expect(sales.reviewSeller(seller.id, l.id, 5)).rejects.toMatchObject({ status: 403 });
      for (const bad of [0, 6, 2.5, -1, '5' as unknown as number, NaN]) {
        await expect(sales.reviewSeller(buyer.id, l.id, bad)).rejects.toMatchObject({ status: 422 });
      }
      expect(events).toHaveLength(0);
      for (const ok of [1, 5]) {
        // 1 và 5 đều hợp lệ; lần đầu thành công
        if (ok === 1) {
          await sales.reviewSeller(buyer.id, l.id, 1);
          await expect(sales.reviewSeller(buyer.id, l.id, 5)).rejects.toMatchObject({ status: 409 });
        }
      }
      expect(events).toEqual([{ listingId: l.id, sellerId: seller.id, stars: 1 }]);
      expect(await ctx.prisma.sellerReview.count()).toBe(1);
    } finally {
      ctx.app.get(EventEmitter2).off(MARKET_EVENTS.sellerReviewed, on);
    }
    await expect(sales.reviewSeller(buyer.id, NIL, 5)).rejects.toMatchObject({ status: 404 });
  });

  it('markSold không có buyerId thì không ai đánh giá được; 5 sao hợp lệ', async () => {
    const seller = await f.user();
    const buyer = await f.user();
    const l = await listings.createListing(seller.id, base);
    await sales.markSold(seller.id, l.id);
    await expect(sales.reviewSeller(buyer.id, l.id, 5)).rejects.toMatchObject({ status: 403 });
    const l2 = await listings.createListing(seller.id, base);
    await expect(sales.markSold(seller.id, l2.id, seller.id)).rejects.toMatchObject({ status: 422 });
    await buyerMessages(buyer.id, l2.id);
    await sales.markSold(seller.id, l2.id, buyer.id);
    await expect(sales.reviewSeller(buyer.id, l2.id, 5)).resolves.toMatchObject({ stars: 5 });
  });

  it('markSold có buyerId: phải có DM mà người mua đã nhắn (tin không ẩn), nếu không 422', async () => {
    const seller = await f.user();
    const buyer = await f.user();
    const l = await listings.createListing(seller.id, base);
    const msg = 'Chỉ chọn được người mua đã nhắn tin với bạn về tin này.';
    // không có DM
    await expect(sales.markSold(seller.id, l.id, buyer.id)).rejects.toMatchObject({ status: 422, message: msg });
    // có DM nhưng chỉ người bán nhắn
    const conv = await sales.contactSeller(buyer.id, l.id);
    await messages.sendMessage(seller.id, { conversationId: conv.id, clientId: 'mk-s', body: 'Còn hàng nhé' });
    await expect(sales.markSold(seller.id, l.id, buyer.id)).rejects.toMatchObject({ status: 422, message: msg });
    // tin của người mua bị ẩn thì không tính
    const m = await messages.sendMessage(buyer.id, { conversationId: conv.id, clientId: 'mk-b', body: 'Mua nhé' });
    await ctx.prisma.message.update({ where: { id: m.id }, data: { hiddenAt: new Date() } });
    await expect(sales.markSold(seller.id, l.id, buyer.id)).rejects.toMatchObject({ status: 422 });
    expect((await ctx.prisma.listing.findUniqueOrThrow({ where: { id: l.id } })).status).toBe('OPEN');
    // DM của người khác không thay thế được
    const friend = await f.user();
    await buyerMessages(friend.id, l.id);
    await expect(sales.markSold(seller.id, l.id, buyer.id)).rejects.toMatchObject({ status: 422 });
  });

  it('người mua đã nhắn → markSold thành công và đánh giá vẫn phát seller.reviewed', async () => {
    const seller = await f.user();
    const buyer = await f.user();
    const l = await listings.createListing(seller.id, base);
    await buyerMessages(buyer.id, l.id);
    await expect(sales.markSold(seller.id, l.id, buyer.id)).resolves.toMatchObject({ status: 'SOLD', buyerId: buyer.id });
    const events: SellerReviewedEvent[] = [];
    const on = (e: SellerReviewedEvent) => events.push(e);
    ctx.app.get(EventEmitter2).on(MARKET_EVENTS.sellerReviewed, on);
    try {
      await sales.reviewSeller(buyer.id, l.id, 5);
    } finally {
      ctx.app.get(EventEmitter2).off(MARKET_EVENTS.sellerReviewed, on);
    }
    expect(events).toEqual([{ listingId: l.id, sellerId: seller.id, stars: 5 }]);
  });

  it('buyer-candidates: chỉ người bán xem được (403 với người khác), liệt kê người đã nhắn', async () => {
    const seller = await f.user();
    const buyer = await f.user({ name: 'Người Mua' });
    const silent = await f.user();
    const l = await listings.createListing(seller.id, base);
    const conv = await sales.contactSeller(silent.id, l.id); // chỉ mở DM, chưa nhắn
    expect(conv.id).toBeTruthy();
    const sellerAgent = await loginAs(ctx, seller.email);
    expect((await sellerAgent.get(`/api/market/listings/${l.id}/buyer-candidates`)).body.items).toEqual([]);
    await buyerMessages(buyer.id, l.id);
    const ok = await sellerAgent.get(`/api/market/listings/${l.id}/buyer-candidates`);
    expect(ok.status).toBe(200);
    expect(ok.body.items).toEqual([{ id: buyer.id, name: 'Người Mua' }]);
    const buyerAgent = await loginAs(ctx, buyer.email);
    expect((await buyerAgent.get(`/api/market/listings/${l.id}/buyer-candidates`)).status).toBe(403);
    await expect(sales.buyerCandidates(buyer.id, l.id)).rejects.toMatchObject({ status: 403 });
  });

  it('bị hạn chế SELL đăng tin → 403', async () => {
    const seller = await f.user();
    await ctx.prisma.restriction.create({ data: { userId: seller.id, feature: 'SELL', until: new Date(ctx.clock.now().getTime() + 3_600_000) } });
    await expect(listings.createListing(seller.id, base)).rejects.toMatchObject({ status: 403, code: 'RESTRICTED' });
    const agent = await loginAs(ctx, seller.email);
    expect((await agent.post('/api/market/listings').send(base)).status).toBe(403);
    ctx.clock.advance(2 * 3_600_000);
    await expect(listings.createListing(seller.id, base)).resolves.toMatchObject({ title: base.title });
  });

  it('nhắn người bán bỏ qua NOBODY; chặn nhau → 404; tự nhắn mình → 422; trả về ConversationDto', async () => {
    const seller = await f.user({ email: 'ban@demo.test' });
    const buyer = await f.user({ email: 'mua@demo.test' });
    const blocked = await f.user();
    await ctx.prisma.user.update({ where: { id: seller.id }, data: { messagePolicy: 'NOBODY' } });
    const l = await listings.createListing(seller.id, base);

    const conv = await sales.contactSeller(buyer.id, l.id);
    expect(conv.type).toBe('DIRECT');
    const again = await sales.contactSeller(buyer.id, l.id);
    expect(again.id).toBe(conv.id);
    expect(await ctx.prisma.conversationMember.count({ where: { conversationId: conv.id } })).toBe(2);

    await expect(sales.contactSeller(seller.id, l.id)).rejects.toMatchObject({ status: 422 });
    await ctx.prisma.block.create({ data: { blockerId: seller.id, blockedId: blocked.id } });
    await expect(sales.contactSeller(blocked.id, l.id)).rejects.toMatchObject({ status: 404 });
    await ctx.prisma.block.create({ data: { blockerId: buyer.id, blockedId: seller.id } });
    await expect(sales.contactSeller(buyer.id, l.id)).rejects.toMatchObject({ status: 404 });
    await expect(sales.contactSeller(buyer.id, NIL)).rejects.toMatchObject({ status: 404 });

    const agent = await loginAs(ctx, 'mua@demo.test');
    await ctx.prisma.block.deleteMany();
    const res = await agent.post(`/api/market/listings/${l.id}/contact`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(conv.id);
  });

  it('giá âm hoặc không nguyên → 422; các trường khác cũng được kiểm', async () => {
    const seller = await f.user({ email: 'ban@demo.test' });
    for (const price of [-1, 1.5, '100', null, undefined, NaN, 3_000_000_000]) {
      await expect(listings.createListing(seller.id, { ...base, price: price as number })).rejects.toMatchObject({ status: 422 });
    }
    await expect(listings.createListing(seller.id, { ...base, title: '  ' })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, category: '' })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, category: 'Phương tiện' })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, courseId: NIL })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, courseId: 'a\u0000b' })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, photoIds: [NIL] })).rejects.toMatchObject({ status: 422 });
    await expect(listings.createListing(seller.id, { ...base, price: 0 })).resolves.toMatchObject({ price: 0 });
    const agent = await loginAs(ctx, 'ban@demo.test');
    const bad = await agent.post('/api/market/listings').send({ ...base, price: -5 });
    expect(bad.status).toBe(422);
    expect(typeof bad.body.message).toBe('string');
  });

  it('ảnh tin: chỉ ảnh của mình, chưa dùng, png/jpeg; xem được qua attachments; ẩn tin → 404', async () => {
    const seller = await f.user({ email: 'ban@demo.test' });
    await f.user({ email: 'khac@demo.test' });
    const a1 = await loginAs(ctx, 'ban@demo.test');
    const a2 = await loginAs(ctx, 'khac@demo.test');
    const up = async (agent: typeof a1, buf: Buffer, name: string) => (await agent.post('/api/uploads').attach('file', buf, name)).body.id as string;
    const mine = await up(a1, PNG, 'a.png');
    const theirs = await up(a2, PNG, 'b.png');
    const pdf = await up(a1, Buffer.from('%PDF-1.4\n%%EOF\n'), 'c.pdf');
    expect((await a1.post('/api/market/listings').send({ ...base, photoIds: [theirs] })).status).toBe(422);
    expect((await a1.post('/api/market/listings').send({ ...base, photoIds: [pdf] })).status).toBe(422);
    const many = [mine, ...(await Promise.all([1, 2, 3, 4].map(() => up(a1, PNG, 'z.png'))))];
    expect((await a1.post('/api/market/listings').send({ ...base, photoIds: many })).status).toBe(422);
    const ok = await a1.post('/api/market/listings').send({ ...base, photoIds: [mine] });
    expect(ok.status).toBe(201);
    expect(ok.body.photos).toEqual([{ id: mine, url: `/api/attachments/${mine}/content` }]);
    expect((await a1.post('/api/market/listings').send({ ...base, photoIds: [mine] })).status).toBe(422);
    expect((await a2.get(`/api/attachments/${mine}/content`)).status).toBe(200);
    await ctx.prisma.listing.update({ where: { id: ok.body.id }, data: { hiddenAt: new Date() } });
    expect((await a2.get(`/api/attachments/${mine}/content`)).status).toBe(404);
    expect(seller.id).toBeTruthy();
  });

  it('danh sách lọc theo loại/môn, cursor đục, chi tiết; mọi người dùng ACTIVE xem được; chưa đăng nhập 401', async () => {
    const lecturer = await f.user({ role: 'LECTURER' });
    const seller = await f.user({ email: 'ban@demo.test' });
    await f.user({ email: 'mua@demo.test' });
    const sec = await f.section({ lecturerId: lecturer.id });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ctx.clock.advance(1000);
      ids.push((await listings.createListing(seller.id, { ...base, title: `Tin ${i}`, category: i % 2 ? 'Đồ điện tử' : 'Giáo trình', courseId: i === 0 ? sec.courseId : undefined })).id);
    }
    const agent = await loginAs(ctx, 'mua@demo.test');
    const p1 = await agent.get('/api/market/listings?limit=2');
    expect(p1.body.items.map((x: { id: string }) => x.id)).toEqual([ids[4], ids[3]]);
    expect(typeof p1.body.nextCursor).toBe('string');
    const p2 = await agent.get(`/api/market/listings?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((x: { id: string }) => x.id)).toEqual([ids[2], ids[1]]);
    expect((await agent.get('/api/market/listings?cursor=xyz')).status).toBe(422);
    const el = await agent.get(`/api/market/listings?category=${encodeURIComponent('Đồ điện tử')}`);
    expect(el.body.items.map((x: { id: string }) => x.id)).toEqual([ids[3], ids[1]]);
    const co = await agent.get(`/api/market/listings?courseId=${sec.courseId}`);
    expect(co.body.items.map((x: { id: string }) => x.id)).toEqual([ids[0]]);
    const d = await agent.get(`/api/market/listings/${ids[0]}`);
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ id: ids[0], price: 50000, status: 'OPEN', seller: { id: seller.id }, course: { id: sec.courseId } });
    expect((await agent.get(`/api/market/listings/${NIL}`)).status).toBe(404);
    expect((await ctx.http().get('/api/market/listings')).status).toBe(401);
  });

  it('moderator ẩn tin qua báo cáo LISTING; tin ẩn biến mất khỏi danh sách, chi tiết, gợi ý, nhắn người bán', async () => {
    const seller = await f.user();
    const reporter = await f.user();
    const mod = await f.user({ role: 'MODERATOR' });
    const l = await listings.createListing(seller.id, base);
    const reports = ctx.app.get(ReportsService);
    const report = await reports.report(reporter.id, { targetType: 'LISTING', targetId: l.id, reason: 'Hàng giả' });
    expect(report.target.authorId).toBe(seller.id);
    await reports.hideTarget(mod.id, report.id);
    expect((await ctx.prisma.listing.findUniqueOrThrow({ where: { id: l.id } })).hiddenAt).not.toBeNull();
    await expect(listings.getListing(reporter.id, l.id)).rejects.toMatchObject({ status: 404 });
    expect((await listings.suggestListings(reporter.id)).length).toBe(0);
    expect((await listings.listListings(reporter.id, {})).items.length).toBe(0);
    await expect(sales.contactSeller(reporter.id, l.id)).rejects.toMatchObject({ status: 404 });
    await expect(reports.report(reporter.id, { targetType: 'LISTING', targetId: l.id, reason: 'Lại' })).rejects.toMatchObject({ status: 404 });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'listing.hide' } })).toBe(1);
  });
});
