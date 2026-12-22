import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type CreateListingInput, type UpdateListingInput } from '../models/market.model';
import { type SessionUser } from '../services/auth/session.service';
import { ListingsService } from '../services/market/listings.service';
import { SalesService } from '../services/market/sales.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const LISTING_ID = uuidParam('Không tìm thấy tin bán hàng này.');

@Controller('market')
export class MarketController {
  constructor(
    private readonly listings: ListingsService,
    private readonly sales: SalesService,
  ) {}

  @Post('listings')
  create(@CurrentUser() user: SessionUser, @Body() body: CreateListingInput | undefined) {
    return this.listings.createListing(user.id, body ?? {});
  }

  @Get('listings')
  list(
    @CurrentUser() user: SessionUser,
    @PageQuery() page: PageOptions,
    @Query('category') category?: string,
    @Query('courseId') courseId?: string,
    @Query('mine') mine?: string,
    @Query('q') q?: string,
  ) {
    return this.listings.listListings(user.id, {
      ...page,
      category,
      courseId,
      mine: mine === 'true' || mine === '1',
      q: typeof q === 'string' ? q : undefined,
    });
  }

  @Get('suggestions')
  async suggestions(@CurrentUser() user: SessionUser) {
    return { items: await this.listings.suggestListings(user.id), nextCursor: null };
  }

  @Get('listings/:id')
  detail(@CurrentUser() user: SessionUser, @Param('id', LISTING_ID) id: string) {
    return this.listings.getListing(user.id, id);
  }

  @Patch('listings/:id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', LISTING_ID) id: string,
    @Body() body: UpdateListingInput | undefined,
  ) {
    return this.listings.updateListing(user.id, id, body ?? {});
  }

  @Delete('listings/:id')
  @HttpCode(200)
  async remove(@CurrentUser() user: SessionUser, @Param('id', LISTING_ID) id: string) {
    await this.listings.deleteListing(user.id, id);
    return { ok: true };
  }

  @Post('listings/:id/contact')
  @HttpCode(200)
  contact(@CurrentUser() user: SessionUser, @Param('id', LISTING_ID) id: string) {
    return this.sales.contactSeller(user.id, id);
  }

  @Get('listings/:id/buyer-candidates')
  async buyerCandidates(@CurrentUser() user: SessionUser, @Param('id', LISTING_ID) id: string) {
    return { items: await this.sales.buyerCandidates(user.id, id), nextCursor: null };
  }

  @Post('listings/:id/sold')
  @HttpCode(200)
  sold(
    @CurrentUser() user: SessionUser,
    @Param('id', LISTING_ID) id: string,
    @Body() body: { buyerId?: string | null } | undefined,
  ) {
    return this.sales.markSold(user.id, id, body?.buyerId);
  }

  @Post('listings/:id/reopen')
  @HttpCode(200)
  reopen(@CurrentUser() user: SessionUser, @Param('id', LISTING_ID) id: string) {
    return this.sales.reopenListing(user.id, id);
  }

  @Post('listings/:id/review')
  review(
    @CurrentUser() user: SessionUser,
    @Param('id', LISTING_ID) id: string,
    @Body() body: { stars?: unknown } | undefined,
  ) {
    return this.sales.reviewSeller(user.id, id, body?.stars);
  }
}
