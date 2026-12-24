import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  MARKET_EVENTS,
  type ConversationDto,
  type ListingDto,
  type SellerReviewDto,
  type SellerReviewedEvent,
} from '@utt/shared';
import { CLOCK, type Clock } from '../../config/clock';
import { isUniqueViolation, PrismaService } from '../../config/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { notBlockedWith } from '../../models/block.model';
import { conflict, forbidden, invalid } from '../../utils/errors';
import { requireScore } from '../../utils/stars';
import { ConversationsService } from '../chat/conversations.service';
import { SafetyService } from '../moderation/safety.service';
import { UsersService } from '../users/users.service';
import { ListingsService } from './listings.service';

/** Giao dịch trên chợ: liên hệ người bán, đánh dấu đã bán, mở bán lại; người mua được ghi nhận đánh giá người bán một lần. */
@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: ListingsService,
    private readonly conversations: ConversationsService,
    private readonly safety: SafetyService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Mở (hoặc dùng lại) hội thoại riêng với người bán, bỏ qua chính sách nhắn tin nhưng vẫn tôn trọng chặn. */
  async contactSeller(buyerId: string, listingId: string): Promise<ConversationDto> {
    const { sellerId } = await this.listings.requireVisible(buyerId, listingId);
    if (sellerId === buyerId) throw invalid('Đây là tin của bạn, không thể tự nhắn tin cho mình.');
    if (await this.safety.isBlocked(buyerId, sellerId)) throw forbidden('Bạn không thể nhắn tin cho người này.');
    return this.conversations.openDirect(buyerId, sellerId, { bypassPolicy: true });
  }

  /** Tin nhắn riêng làm căn cứ chọn người mua: chưa bị ẩn, của người không chặn nhau với người bán. */
  private messagesTo(sellerId: string): Prisma.MessageWhereInput {
    return {
      hiddenAt: null,
      sender: notBlockedWith(sellerId),
      conversation: { type: 'DIRECT', members: { some: { userId: sellerId } } },
    };
  }

  /** Người đã nhắn riêng cho người bán, để người bán chọn người mua. */
  async buyerCandidates(sellerId: string, listingId: string): Promise<{ id: string; name: string }[]> {
    await this.listings.requireOwn(sellerId, listingId, 'Chỉ người bán mới xem được danh sách người mua.');
    const rows = await this.prisma.message.findMany({
      where: { ...this.messagesTo(sellerId), senderId: { not: sellerId } },
      distinct: ['senderId'],
      select: { senderId: true },
    });
    const users = await this.users.findByIds(rows.map((r) => r.senderId));
    return users
      .filter((u) => u.status === 'ACTIVE')
      .map((u) => ({ id: u.id, name: u.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  /** `buyerId` (nếu có) là người được phép đánh giá. */
  async markSold(sellerId: string, listingId: string, buyerId: string | null = null): Promise<ListingDto> {
    await this.listings.requireOwn(sellerId, listingId, 'Chỉ người bán mới đánh dấu đã bán.');
    if (buyerId !== null) await this.assertBuyer(sellerId, buyerId);
    const sold = await this.prisma.listing.updateMany({
      where: { id: listingId, status: 'OPEN', hiddenAt: null },
      data: { status: 'SOLD', buyerId },
    });
    if (sold.count === 0) throw conflict('Tin này đã được đánh dấu đã bán.');
    return this.listings.getListing(sellerId, listingId);
  }

  /** Mở bán lại tin đã bán (giao dịch không thành). Tin đã có đánh giá thì giữ nguyên. */
  async reopenListing(sellerId: string, listingId: string): Promise<ListingDto> {
    const listing = await this.listings.requireOwn(sellerId, listingId, 'Chỉ người bán mới mở bán lại được tin này.');
    if (listing.status !== 'OPEN') {
      if (listing.review)
        throw conflict('Người mua đã đánh giá giao dịch này nên không mở bán lại được. Hãy đăng tin mới.');
      await this.prisma.listing.update({ where: { id: listingId }, data: { status: 'OPEN', buyerId: null } });
    }
    return this.listings.getListing(sellerId, listingId);
  }

  /** Chỉ người mua do người bán ghi khi đánh dấu đã bán, một lần duy nhất, 1–5 sao. */
  async reviewSeller(reviewerId: string, listingId: string, input: unknown): Promise<SellerReviewDto> {
    const stars = requireScore(input, 'Số sao phải là số nguyên từ 1 đến 5.');
    const listing = await this.listings.requireVisible(reviewerId, listingId);
    if (listing.buyerId !== reviewerId) throw forbidden('Chỉ người mua của tin này mới đánh giá được người bán.');
    if (listing.status !== 'SOLD') throw forbidden('Chỉ đánh giá được khi tin đã bán.');
    try {
      await this.prisma.sellerReview.create({ data: { listingId, reviewerId, stars, createdAt: this.clock.now() } });
    } catch (e) {
      throw isUniqueViolation(e) ? conflict('Bạn đã đánh giá người bán cho tin này rồi.') : e;
    }
    this.events.emit(MARKET_EVENTS.sellerReviewed, {
      listingId,
      sellerId: listing.sellerId,
      stars,
    } satisfies SellerReviewedEvent);
    return { listingId, stars };
  }

  /** Người mua phải là tài khoản ACTIVE khác người bán và đã nhắn riêng cho người bán. */
  private async assertBuyer(sellerId: string, buyerId: unknown): Promise<void> {
    if (typeof buyerId !== 'string' || !buyerId) throw invalid('Người mua không hợp lệ.');
    if (buyerId === sellerId) throw invalid('Người mua không thể là chính bạn.');
    if ((await this.users.findById(buyerId))?.status !== 'ACTIVE') throw invalid('Người mua không tồn tại.');
    const messages = await this.prisma.message.count({ where: { ...this.messagesTo(sellerId), senderId: buyerId } });
    if (messages === 0) throw invalid('Chỉ chọn được người mua đã nhắn tin với bạn về tin này.');
  }
}
