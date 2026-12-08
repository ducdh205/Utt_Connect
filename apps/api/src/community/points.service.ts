import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  BADGE_THRESHOLDS,
  DOCUMENT_EVENTS,
  LEARNING_EVENTS,
  MARKET_EVENTS,
  type AnswerAcceptedEvent,
  type BadgeLevel,
  type BadgesDto,
  type DocumentEvent,
  type PointReason,
  type SellerReviewedEvent,
} from '@utt/shared';
import { CLOCK, type Clock } from '../common/clock';
import { PrismaService } from '../common/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { DocumentsService } from '../documents/documents.service';

export const DOCUMENT_RATED_POINTS = 10;
export const ANSWER_ACCEPTED_POINTS = 5;
export const SELLER_REVIEWED_POINTS = 3;
/** Tài liệu cần ít nhất ngần này đánh giá và điểm trung bình tối thiểu để người tải được cộng điểm. */
export const DOCUMENT_MIN_RATINGS = 3;
export const DOCUMENT_MIN_AVG = 4;
export const SELLER_MIN_STARS = 4;

/** Sổ điểm uy tín: mỗi (reason, sourceId) chỉ có một dòng nhờ ràng buộc duy nhất ở DB; huy hiệu tính từ tổng điểm. */
@Injectable()
export class PointsService {
  private readonly log = new Logger(PointsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docs: DocumentsService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Trả true nếu vừa cộng; gặp unique (đã cộng rồi) thì bỏ qua và trả false. */
  async awardPoints(userId: string, reason: PointReason, sourceId: string, points: number): Promise<boolean> {
    try {
      await this.prisma.pointEntry.create({ data: { userId, reason, sourceId, points, createdAt: this.clock.now() } });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
      throw e;
    }
  }

  /** Thu hồi điểm đã cộng cho (reason, sourceId); không có thì không làm gì. */
  async revokePoints(reason: PointReason, sourceId: string): Promise<void> {
    await this.prisma.pointEntry.deleteMany({ where: { reason, sourceId } });
  }

  async getBadges(userId: string): Promise<BadgesDto> {
    const agg = await this.prisma.pointEntry.aggregate({ where: { userId }, _sum: { points: true } });
    const points = agg._sum.points ?? 0;
    const badges = (Object.keys(BADGE_THRESHOLDS) as BadgeLevel[]).filter((b) => points >= BADGE_THRESHOLDS[b]);
    return { points, badges };
  }

  // ---------- sự kiện ----------

  @OnEvent(DOCUMENT_EVENTS.rated)
  async onDocumentRated(e: DocumentEvent): Promise<void> {
    await this.guard(async () => {
      const s = await this.docs.getRatingSummary(e.documentId);
      if (!s || s.removed || s.count < DOCUMENT_MIN_RATINGS || s.avg < DOCUMENT_MIN_AVG) return;
      await this.awardPoints(s.uploaderId, 'DOCUMENT_RATED', e.documentId, DOCUMENT_RATED_POINTS);
    });
  }

  @OnEvent(DOCUMENT_EVENTS.removed)
  async onDocumentRemoved(e: DocumentEvent): Promise<void> {
    await this.guard(() => this.revokePoints('DOCUMENT_RATED', e.documentId));
  }

  @OnEvent(LEARNING_EVENTS.answerAccepted)
  async onAnswerAccepted(e: AnswerAcceptedEvent): Promise<void> {
    await this.guard(async () => void (await this.awardPoints(e.authorId, 'ANSWER_ACCEPTED', e.answerId, ANSWER_ACCEPTED_POINTS)));
  }

  @OnEvent(MARKET_EVENTS.sellerReviewed)
  async onSellerReviewed(e: SellerReviewedEvent): Promise<void> {
    if (e.stars < SELLER_MIN_STARS) return;
    await this.guard(async () => void (await this.awardPoints(e.sellerId, 'SELLER_REVIEWED', e.listingId, SELLER_REVIEWED_POINTS)));
  }

  /** Lỗi tính điểm không được làm hỏng thao tác gốc của người dùng. */
  private async guard(fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      this.log.error(`Không cập nhật được điểm uy tín: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
