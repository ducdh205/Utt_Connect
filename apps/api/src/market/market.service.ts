import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  LISTING_CATEGORIES,
  LISTING_CATEGORY_MAX,
  LISTING_DESCRIPTION_MAX,
  LISTING_PHOTOS_MAX,
  LISTING_PRICE_MAX,
  LISTING_TITLE_MAX,
  MARKET_EVENTS,
  toSearch,
  type ConversationDto,
  type ListingDto,
  type Page,
  type SellerReviewDto,
  type SellerReviewedEvent,
} from '@utt/shared';
import { AttachmentsService } from '../chat/attachments.service';
import type { ListingAccess } from '../chat/post-access';
import { ChatService } from '../chat/chat.service';
import { ClassesService } from '../classes/classes.service';
import { CLOCK, type Clock } from '../common/clock';
import { AppError } from '../common/errors';
import { escapeLike } from '../common/sql';
import { assertClean } from '../common/text';
import { paginate } from '../common/pagination';
import { PrismaService } from '../common/prisma.service';
import { decodeCursor, encodeCursor, FEED_DEFAULT_LIMIT, FEED_MAX_LIMIT } from '../feed/feed.service';
import { Prisma } from '../generated/prisma/client';
import { ModerationService } from '../moderation/moderation.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const SUGGEST_MAX = 20;
const NOT_FOUND = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin bán hàng này.');
const bad = (message: string) => new AppError(422, 'VALIDATION', message);

const listingInclude = {
  photos: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: { id: true } },
  course: { select: { id: true, code: true, name: true } },
  review: { select: { stars: true, reviewerId: true } },
} satisfies Prisma.ListingInclude;
type ListingRow = Prisma.ListingGetPayload<{ include: typeof listingInclude }>;

interface CreateListingInput {
  title: unknown;
  price: unknown;
  category: unknown;
  description?: unknown;
  courseId?: unknown;
  photoIds?: unknown;
}

/** Người bán sửa tin: chỉ các trường gửi lên mới đổi. */
interface UpdateListingInput {
  title?: unknown;
  price?: unknown;
  category?: unknown;
  description?: unknown;
}

interface ListListingsInput {
  cursor?: string;
  limit?: number;
  category?: string;
  courseId?: string;
  /** Chỉ tin của chính mình (mọi trạng thái). */
  mine?: boolean;
  /** Tìm trong tiêu đề và mô tả, không dấu. */
  q?: string;
}

function listingTitle(v: unknown): string {
  const title = text(v, 'Tiêu đề', LISTING_TITLE_MAX);
  assertClean(title);
  return title;
}

function listingCategory(v: unknown): string {
  const category = text(v, 'Loại hàng', LISTING_CATEGORY_MAX);
  if (!(LISTING_CATEGORIES as readonly string[]).includes(category)) throw bad(`Loại hàng phải là một trong: ${LISTING_CATEGORIES.join(', ')}.`);
  return category;
}

function listingPrice(price: unknown): number {
  if (typeof price !== 'number' || !Number.isInteger(price) || price < 0 || price > LISTING_PRICE_MAX) {
    throw bad(`Giá phải là số nguyên từ 0 đến ${LISTING_PRICE_MAX.toLocaleString('vi-VN')} đồng.`);
  }
  return price;
}

/** Mô tả không bắt buộc. */
function listingDescription(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw bad('Mô tả không hợp lệ.');
  const d = v.normalize('NFC').trim();
  if (d.length > LISTING_DESCRIPTION_MAX) throw bad(`Mô tả tối đa ${LISTING_DESCRIPTION_MAX} ký tự.`);
  assertClean(d);
  return d;
}

function text(v: unknown, label: string, max: number): string {
  const s = typeof v === 'string' ? v.normalize('NFC').trim() : '';
  if (!s) throw bad(`${label} không được để trống.`);
  if (s.length > max) throw bad(`${label} tối đa ${max} ký tự.`);
  return s;
}

/** Chợ sinh viên: tin bán đồ, không có thanh toán. Người bán đánh dấu đã bán, người mua (nếu được ghi) đánh giá một lần. */
@Injectable()
export class MarketService implements ListingAccess, OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly chat: ChatService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    private readonly moderation: ModerationService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.attachments.registerListingAccess(this);
    this.moderation.registerTarget('LISTING', {
      canSee: async (userId, id) => {
        const l = await this.prisma.listing.findFirst({ where: { id, hiddenAt: null }, select: { sellerId: true } });
        return !!l && !(await this.safety.isBlocked(userId, l.sellerId));
      },
      preview: async (id) => {
        const l = await this.prisma.listing.findUnique({ where: { id }, select: { title: true, hiddenAt: true, sellerId: true } });
        if (!l) return null;
        const seller = await this.users.findById(l.sellerId);
        return { summary: l.title, hidden: l.hiddenAt !== null, authorId: l.sellerId, authorName: seller?.name ?? null };
      },
      hide: async (actorId, id) => {
        await this.hideListing(actorId, id);
        return { action: 'listing.hide', targetType: 'Listing' };
      },
      unhide: async (_actorId, id) => {
        await this.prisma.listing.updateMany({ where: { id }, data: { hiddenAt: null } });
        return { action: 'listing.unhide', targetType: 'Listing' };
      },
    });
  }

  async isListingVisible(listingId: string): Promise<boolean> {
    return (await this.prisma.listing.count({ where: { id: listingId, hiddenAt: null } })) > 0;
  }

  /** Kiểm duyệt viên hoặc quản trị ẩn tin; ẩn lại là không đổi gì. */
  async hideListing(actorId: string, listingId: string): Promise<void> {
    await this.users.assertStaff(actorId, 'Bạn không có quyền ẩn tin bán hàng.');
    if (!(await this.prisma.listing.findUnique({ where: { id: listingId }, select: { id: true } }))) throw NOT_FOUND();
    await this.prisma.listing.updateMany({ where: { id: listingId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
  }

  async createListing(sellerId: string, input: CreateListingInput): Promise<ListingDto> {
    await this.safety.assertNotRestricted(sellerId, 'SELL');
    const title = listingTitle(input.title);
    const category = listingCategory(input.category);
    const price = listingPrice(input.price);
    const description = listingDescription(input.description);
    let courseId: string | null = null;
    if (input.courseId !== undefined && input.courseId !== null && input.courseId !== '') {
      if (typeof input.courseId !== 'string') throw bad('Môn học không hợp lệ.');
      try {
        courseId = (await this.classes.getCourse(input.courseId)).id;
      } catch {
        throw bad('Môn học không tồn tại.');
      }
    }
    const raw = input.photoIds ?? [];
    if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string' || !x)) throw bad('Ảnh đính kèm không hợp lệ.');
    const photoIds = [...new Set(raw as string[])];
    if (photoIds.length !== raw.length) throw bad('Ảnh đính kèm bị lặp.');
    if (photoIds.length > LISTING_PHOTOS_MAX) throw bad(`Mỗi tin tối đa ${LISTING_PHOTOS_MAX} ảnh.`);
    await this.attachments.assertListingPhotos(sellerId, photoIds);
    const id = await this.prisma.$transaction(async (tx) => {
      const row = await tx.listing.create({ data: { sellerId, title, price, category, description, courseId, createdAt: this.clock.now() } });
      await this.attachments.claimForListing(tx, sellerId, row.id, photoIds);
      return row.id;
    });
    return this.getListing(sellerId, id);
  }

  async getListing(userId: string, listingId: string): Promise<ListingDto> {
    return (await this.toDtos(userId, [await this.requireVisible(listingId)]))[0];
  }

  async listListings(userId: string, q: ListListingsInput = {}): Promise<Page<ListingDto>> {
    const limit = q.limit === undefined || !Number.isFinite(q.limit) ? FEED_DEFAULT_LIMIT : Math.min(FEED_MAX_LIMIT, Math.max(1, Math.floor(q.limit)));
    const and: Prisma.ListingWhereInput[] = [];
    const where: Prisma.ListingWhereInput = { hiddenAt: null, AND: and };
    if (q.mine) {
      where.sellerId = userId;
    } else {
      where.status = 'OPEN';
      const blocked = await this.safety.blockedWith(userId);
      if (blocked.length > 0) where.sellerId = { notIn: blocked };
    }
    if (q.category) where.category = q.category;
    if (q.courseId) where.courseId = q.courseId;
    const needle = toSearch(q.q ?? '');
    if (needle) {
      const pattern = `%${escapeLike(needle)}%`;
      const hits = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT l."id" FROM "Listing" l
        WHERE l."hiddenAt" IS NULL
          AND replace(unaccent(lower(l."title" || ' ' || l."description")), 'đ', 'd') LIKE ${pattern}`);
      and.push({ id: { in: hits.map((h) => h.id) } });
    }
    if (q.cursor) {
      const c = decodeCursor(q.cursor);
      and.push({ OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] });
    }
    const rows = await this.prisma.listing.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: listingInclude,
    });
    const page = paginate(rows, limit, (r) => encodeCursor(r.createdAt, r.id));
    return { items: await this.toDtos(userId, page.items), nextCursor: page.nextCursor };
  }

  /** Tin OPEN thuộc môn đang học (hoặc đang dạy) xếp trước, sau đó mới nhất; tối đa 20; bỏ tin của mình và của người chặn nhau. */
  async suggestListings(userId: string): Promise<ListingDto[]> {
    const courseIds = [...new Set((await this.classes.listMySections(userId)).items.map((s) => s.course.id))];
    const blocked = await this.safety.blockedWith(userId);
    const base: Prisma.ListingWhereInput = {
      status: 'OPEN',
      hiddenAt: null,
      sellerId: { notIn: [userId, ...blocked] },
    };
    const order = [{ createdAt: 'desc' }, { id: 'desc' }] as const;
    const first = courseIds.length
      ? await this.prisma.listing.findMany({ where: { ...base, courseId: { in: courseIds } }, orderBy: [...order], take: SUGGEST_MAX, include: listingInclude })
      : [];
    const rest =
      first.length < SUGGEST_MAX
        ? await this.prisma.listing.findMany({
            where: { ...base, ...(courseIds.length ? { OR: [{ courseId: null }, { courseId: { notIn: courseIds } }] } : {}) },
            orderBy: [...order],
            take: SUGGEST_MAX - first.length,
            include: listingInclude,
          })
        : [];
    return this.toDtos(userId, [...first, ...rest]);
  }

  /** Chỉ người bán đánh dấu đã bán; `buyerId` (nếu có) là người được phép đánh giá. */
  async markSold(sellerId: string, listingId: string, buyerId?: string | null): Promise<ListingDto> {
    const l = await this.requireVisible(listingId);
    if (l.sellerId !== sellerId) throw new AppError(403, 'FORBIDDEN', 'Chỉ người bán mới đánh dấu đã bán.');
    if (buyerId !== undefined && buyerId !== null) {
      if (typeof buyerId !== 'string' || !buyerId) throw bad('Người mua không hợp lệ.');
      if (buyerId === sellerId) throw bad('Người mua không thể là chính bạn.');
      const buyer = await this.users.findById(buyerId);
      if (!buyer || buyer.status !== 'ACTIVE') throw bad('Người mua không tồn tại.');
      if (!(await this.hasMessagedSeller(sellerId, buyerId))) throw bad('Chỉ chọn được người mua đã nhắn tin với bạn về tin này.');
    }
    const done = await this.prisma.listing.updateMany({ where: { id: listingId, status: 'OPEN', hiddenAt: null }, data: { status: 'SOLD', buyerId: buyerId ?? null } });
    if (done.count === 0) throw new AppError(409, 'CONFLICT', 'Tin này đã được đánh dấu đã bán.');
    return this.getListing(sellerId, listingId);
  }

  /** Người bán sửa tiêu đề, giá, loại hàng hoặc mô tả của tin. */
  async updateListing(sellerId: string, listingId: string, input: UpdateListingInput): Promise<ListingDto> {
    await this.requireOwn(sellerId, listingId, 'Chỉ người bán mới sửa được tin này.');
    const data: Prisma.ListingUpdateInput = {};
    if (input.title !== undefined) data.title = listingTitle(input.title);
    if (input.category !== undefined) data.category = listingCategory(input.category);
    if (input.price !== undefined) data.price = listingPrice(input.price);
    if (input.description !== undefined) data.description = listingDescription(input.description);
    if (Object.keys(data).length) await this.prisma.listing.update({ where: { id: listingId }, data });
    return this.getListing(sellerId, listingId);
  }

  /** Người bán mở bán lại tin đã bán (giao dịch không thành). Tin đã có đánh giá thì giữ nguyên. */
  async reopenListing(sellerId: string, listingId: string): Promise<ListingDto> {
    const l = await this.requireOwn(sellerId, listingId, 'Chỉ người bán mới mở bán lại được tin này.');
    if (l.status === 'OPEN') return this.getListing(sellerId, listingId);
    if (l.review) throw new AppError(409, 'CONFLICT', 'Người mua đã đánh giá giao dịch này nên không mở bán lại được. Hãy đăng tin mới.');
    await this.prisma.listing.update({ where: { id: listingId }, data: { status: 'OPEN', buyerId: null } });
    return this.getListing(sellerId, listingId);
  }

  /** Người bán xóa tin của mình (ẩn khỏi chợ; báo cáo và đánh giá cũ vẫn giữ). */
  async deleteListing(sellerId: string, listingId: string): Promise<void> {
    await this.requireOwn(sellerId, listingId, 'Chỉ người bán mới xóa được tin này.');
    await this.prisma.listing.updateMany({ where: { id: listingId, hiddenAt: null }, data: { hiddenAt: this.clock.now() } });
  }

  private async requireOwn(sellerId: string, listingId: string, forbidden: string): Promise<ListingRow> {
    const l = await this.requireVisible(listingId);
    if (l.sellerId !== sellerId) throw new AppError(403, 'FORBIDDEN', forbidden);
    return l;
  }

  /** Người đã nhắn riêng cho người bán (có ít nhất một tin không bị ẩn): danh sách để người bán chọn người mua. Chỉ người bán xem được. */
  async buyerCandidates(sellerId: string, listingId: string): Promise<{ id: string; name: string }[]> {
    const l = await this.requireVisible(listingId);
    if (l.sellerId !== sellerId) throw new AppError(403, 'FORBIDDEN', 'Chỉ người bán mới xem được danh sách người mua.');
    const rows = await this.prisma.message.findMany({
      where: { hiddenAt: null, senderId: { not: sellerId }, conversation: { type: 'DIRECT', members: { some: { userId: sellerId } } } },
      distinct: ['senderId'],
      select: { senderId: true },
    });
    const users = await this.users.findByIds(rows.map((r) => r.senderId));
    return users.filter((u) => u.status === 'ACTIVE').map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  /** Tin nhắn đã nằm trong CSDL nên chắc chắn có trước lúc gọi markSold; chỉ cần có một tin chưa ẩn của người mua trong DM với người bán. */
  private async hasMessagedSeller(sellerId: string, buyerId: string): Promise<boolean> {
    const m = await this.prisma.message.findFirst({
      where: {
        senderId: buyerId,
        hiddenAt: null,
        conversation: { type: 'DIRECT', AND: [{ members: { some: { userId: sellerId } } }, { members: { some: { userId: buyerId } } }] },
      },
      select: { id: true },
    });
    return m !== null;
  }

  /** Chỉ buyerId do người bán ghi khi đánh dấu đã bán được đánh giá, một lần duy nhất, 1–5 sao. */
  async reviewSeller(reviewerId: string, listingId: string, stars: unknown): Promise<SellerReviewDto> {
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('Số sao phải là số nguyên từ 1 đến 5.');
    const l = await this.requireVisible(listingId);
    if (l.buyerId === null || l.buyerId !== reviewerId) throw new AppError(403, 'FORBIDDEN', 'Chỉ người mua của tin này mới đánh giá được người bán.');
    if (l.status !== 'SOLD') throw new AppError(403, 'FORBIDDEN', 'Chỉ đánh giá được khi tin đã bán.');
    try {
      await this.prisma.sellerReview.create({ data: { listingId, reviewerId, stars, createdAt: this.clock.now() } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new AppError(409, 'CONFLICT', 'Bạn đã đánh giá người bán cho tin này rồi.');
      }
      throw e;
    }
    this.events.emit(MARKET_EVENTS.sellerReviewed, { listingId, sellerId: l.sellerId, stars } satisfies SellerReviewedEvent);
    return { listingId, stars };
  }

  /** Mở (hoặc dùng lại) hội thoại riêng với người bán, bỏ qua chính sách nhắn tin nhưng vẫn tôn trọng chặn. */
  async contactSeller(buyerId: string, listingId: string): Promise<ConversationDto> {
    const l = await this.requireVisible(listingId);
    if (l.sellerId === buyerId) throw bad('Đây là tin của bạn, không thể tự nhắn tin cho mình.');
    if (await this.safety.isBlocked(buyerId, l.sellerId)) throw new AppError(403, 'FORBIDDEN', 'Bạn không thể nhắn tin cho người này.');
    return this.chat.openDirect(buyerId, l.sellerId, { bypassPolicy: true });
  }

  // ---------- nội bộ ----------

  private async requireVisible(listingId: string): Promise<ListingRow> {
    const l = await this.prisma.listing.findFirst({ where: { id: listingId, hiddenAt: null }, include: listingInclude });
    if (!l) throw NOT_FOUND();
    return l;
  }

  private async toDtos(viewerId: string, rows: ListingRow[]): Promise<ListingDto[]> {
    const sellerIds = [...new Set(rows.map((r) => r.sellerId))];
    const [sellers, ratings] = await Promise.all([
      this.users.findByIds(sellerIds),
      Promise.all(
        sellerIds.map(async (id) => {
          const a = await this.prisma.sellerReview.aggregate({ where: { listing: { sellerId: id } }, _avg: { stars: true }, _count: { _all: true } });
          return [id, { avg: a._avg.stars === null ? null : Math.round(a._avg.stars * 10) / 10, count: a._count._all }] as const;
        }),
      ),
    ]);
    const names = new Map(sellers.map((u) => [u.id, u.name]));
    const rating = new Map(ratings);
    return rows.map((r) => {
      const party = viewerId === r.sellerId || viewerId === r.buyerId;
      return {
        id: r.id,
        seller: { id: r.sellerId, name: names.get(r.sellerId) ?? 'Người dùng đã xóa', ratingAvg: rating.get(r.sellerId)?.avg ?? null, ratingCount: rating.get(r.sellerId)?.count ?? 0 },
        title: r.title,
        price: r.price,
        courseId: r.courseId,
        course: r.course,
        category: r.category,
        description: r.description,
        status: r.status,
        buyerId: party ? r.buyerId : null,
        photos: r.photos.map((p) => ({ id: p.id, url: `/api/attachments/${p.id}/content` })),
        createdAt: r.createdAt.toISOString(),
        canReview: r.status === 'SOLD' && r.buyerId === viewerId && r.review === null,
        reviewStars: party ? (r.review?.stars ?? null) : null,
      };
    });
  }
}
