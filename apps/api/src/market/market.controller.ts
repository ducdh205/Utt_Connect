import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { MarketService } from './market.service';

const LISTING = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tin bán hàng này.') });

@Controller('market')
export class MarketController {
  constructor(private readonly market: MarketService) {}

  @Post('listings')
  create(@CurrentUser() user: SessionUser, @Body() b: Record<string, unknown> | undefined) {
    return this.market.createListing(user.id, { title: b?.title, price: b?.price, category: b?.category, courseId: b?.courseId, photoIds: b?.photoIds });
  }

  @Get('listings')
  list(
    @CurrentUser() user: SessionUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('category') category?: string,
    @Query('courseId') courseId?: string,
    @Query('mine') mine?: string,
  ) {
    return this.market.listListings(user.id, {
      cursor: cursor || undefined,
      limit: parseLimit(limit),
      category: category || undefined,
      courseId: courseId || undefined,
      mine: mine === 'true' || mine === '1',
    });
  }

  @Get('suggestions')
  async suggestions(@CurrentUser() user: SessionUser) {
    return { items: await this.market.suggestListings(user.id), nextCursor: null };
  }

  @Get('listings/:id')
  detail(@CurrentUser() user: SessionUser, @Param('id', LISTING) id: string) {
    return this.market.getListing(user.id, id);
  }

  @Post('listings/:id/sold')
  @HttpCode(200)
  sold(@CurrentUser() user: SessionUser, @Param('id', LISTING) id: string, @Body() b: { buyerId?: unknown } | undefined) {
    return this.market.markSold(user.id, id, b?.buyerId as string | null | undefined);
  }

  @Get('listings/:id/buyer-candidates')
  async buyerCandidates(@CurrentUser() user: SessionUser, @Param('id', LISTING) id: string) {
    return { items: await this.market.buyerCandidates(user.id, id), nextCursor: null };
  }

  @Post('listings/:id/review')
  review(@CurrentUser() user: SessionUser, @Param('id', LISTING) id: string, @Body() b: { stars?: unknown } | undefined) {
    return this.market.reviewSeller(user.id, id, b?.stars);
  }

  @Post('listings/:id/contact')
  @HttpCode(200)
  contact(@CurrentUser() user: SessionUser, @Param('id', LISTING) id: string) {
    return this.market.contactSeller(user.id, id);
  }
}
