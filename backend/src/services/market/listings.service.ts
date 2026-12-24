import { Inject, Injectable } from '@nestjs/common';
import { attachmentUrl, toSearch, type ListingDto, type Page } from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { PrismaService } from '../../config/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import {
  listingCategory,
  listingDescription,
  listingInclude,
  listingPhotoIds,
  listingPrice,
  listingTitle,
  visibleListing,
  type CreateListingInput,
  type ListingRow,
  type ListListingsInput,
  type UpdateListingInput,
} from '../../models/market.model';
import { unique } from '../../utils/collections';
import { forbidden, notFound } from '../../utils/errors';
import { clampLimit, cursorPage, NEWEST_FIRST, olderThanCursor } from '../../utils/pagination';
import { roundStars } from '../../utils/stars';
import { containsPattern } from '../../utils/text';
import { AttachmentsService } from '../chat/attachments.service';
import { ClassesService } from '../classes/classes.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';

const SUGGEST_MAX = 20;

/** Chợ sinh viên: đăng, tìm, sửa, xóa tin bán đồ. Không có thanh toán. */
@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly classes: ClassesService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async createListing(sellerId: string, input: CreateListingInput): Promise<ListingDto> {
    await this.safety.assertNotRestricted(sellerId, 'SELL');
    const data = {
      title: listingTitle(input.title),
      category: listingCategory(input.category),
      price: listingPrice(input.price),
      description: listingDescription(input.description),
      courseId: await this.classes.findCourseId(input.courseId),
    };
    const photoIds = listingPhotoIds(input.photoIds);
    await this.attachments.assertPhotos(sellerId, photoIds);
    const id = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.listing.create({ data: { ...data, sellerId, createdAt: this.clock.now() } });
      await this.attachments.claimPhotos(tx, sellerId, photoIds, { listingId: listing.id });
      return listing.id;
    });
    return this.getListing(sellerId, id);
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

  /** Người bán xóa tin của mình (ẩn khỏi chợ; báo cáo và đánh giá cũ vẫn giữ). */
  async deleteListing(sellerId: string, listingId: string): Promise<void> {
    await this.requireOwn(sellerId, listingId, 'Chỉ người bán mới xóa được tin này.');
    await this.prisma.listing.updateMany({
      where: { id: listingId, hiddenAt: null },
      data: { hiddenAt: this.clock.now() },
    });
  }

  async getListing(userId: string, listingId: string): Promise<ListingDto> {
    return (await this.toDtos(userId, [await this.requireVisible(userId, listingId)]))[0];
  }

  async listListings(userId: string, q: ListListingsInput = {}): Promise<Page<ListingDto>> {
    const limit = clampLimit(q.limit);
    const rows = await this.prisma.listing.findMany({
      where: {
        hiddenAt: null,
        ...(q.mine
          ? { sellerId: userId }
          : { status: 'OPEN', sellerId: { notIn: await this.safety.blockedWith(userId) } }),
        category: q.category || undefined,
        courseId: q.courseId || undefined,
        AND: [await this.matching(q.q), olderThanCursor(q.cursor)],
      },
      orderBy: NEWEST_FIRST,
      take: limit + 1,
      include: listingInclude,
    });
    const { items, nextCursor } = cursorPage(rows, limit);
    return { items: await this.toDtos(userId, items), nextCursor };
  }

  /** Tin OPEN thuộc môn đang học (hoặc đang dạy) xếp trước, sau đó mới nhất; tối đa 20; bỏ tin của mình và của người chặn nhau. */
  async suggestListings(userId: string): Promise<ListingDto[]> {
    const { items: sections } = await this.classes.listMySections(userId);
    const courseIds = unique(sections.map((s) => s.course.id));
    const blocked = await this.safety.blockedWith(userId);
    const findOpen = (where: Prisma.ListingWhereInput, take: number) =>
      this.prisma.listing.findMany({
        where: { ...where, status: 'OPEN', hiddenAt: null, sellerId: { notIn: [userId, ...blocked] } },
        orderBy: NEWEST_FIRST,
        take,
        include: listingInclude,
      });
    const mine = await findOpen({ courseId: { in: courseIds } }, SUGGEST_MAX);
    const others = await findOpen(
      { OR: [{ courseId: null }, { courseId: { notIn: courseIds } }] },
      SUGGEST_MAX - mine.length,
    );
    return this.toDtos(userId, [...mine, ...others]);
  }

  /** Tin người này mở được; không thì 404. */
  async requireVisible(viewerId: string, listingId: string): Promise<ListingRow> {
    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, ...visibleListing(viewerId) },
      include: listingInclude,
    });
    if (!listing) throw notFound('Không tìm thấy tin bán hàng này.');
    return listing;
  }

  /** Tin của chính `sellerId`; người khác thì 403 với `message`. */
  async requireOwn(sellerId: string, listingId: string, message: string): Promise<ListingRow> {
    const listing = await this.requireVisible(sellerId, listingId);
    if (listing.sellerId !== sellerId) throw forbidden(message);
    return listing;
  }

  /** Điều kiện khớp tiêu đề hoặc mô tả, không dấu. */
  private async matching(q = ''): Promise<Prisma.ListingWhereInput> {
    const needle = toSearch(q);
    if (!needle) return {};
    const hits = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT l."id" FROM "Listing" l
      WHERE l."hiddenAt" IS NULL
        AND replace(unaccent(lower(l."title" || ' ' || l."description")), 'đ', 'd') LIKE ${containsPattern(needle)}`);
    return { id: { in: hits.map((h) => h.id) } };
  }

  private async ratingOf(sellerId: string) {
    const { _avg, _count } = await this.prisma.sellerReview.aggregate({
      where: { listing: { sellerId } },
      _avg: { stars: true },
      _count: { _all: true },
    });
    return { ratingAvg: _avg.stars === null ? null : roundStars(_avg.stars), ratingCount: _count._all };
  }

  private async toDtos(viewerId: string, rows: ListingRow[]): Promise<ListingDto[]> {
    const users = await this.users.mapByIds(rows.map((r) => r.sellerId));
    const sellers = new Map(
      await Promise.all(
        unique(rows.map((r) => r.sellerId)).map(
          async (id) =>
            [id, { id, name: users.get(id)?.name ?? 'Người dùng đã xóa', ...(await this.ratingOf(id)) }] as const,
        ),
      ),
    );
    return rows.map((r) => {
      // Chỉ người bán và người mua biết ai mua và mua được đánh giá mấy sao.
      const isParty = viewerId === r.sellerId || viewerId === r.buyerId;
      return {
        id: r.id,
        seller: sellers.get(r.sellerId)!,
        title: r.title,
        price: r.price,
        courseId: r.courseId,
        course: r.course,
        category: r.category,
        description: r.description,
        status: r.status,
        buyerId: isParty ? r.buyerId : null,
        photos: r.photos.map((p) => ({ id: p.id, url: attachmentUrl(p.id) })),
        createdAt: r.createdAt.toISOString(),
        canReview: r.status === 'SOLD' && r.buyerId === viewerId && r.review === null,
        reviewStars: isParty ? (r.review?.stars ?? null) : null,
      };
    });
  }
}
