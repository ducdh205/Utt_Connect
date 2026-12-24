import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type CommunityFilterInput, type CommunityPostInput } from '../models/community.model';
import { type SessionUser } from '../services/auth/session.service';
import { CommunityPostsService } from '../services/community/community-posts.service';
import { CommunitySavesService } from '../services/community/community-saves.service';
import { PointsService } from '../services/community/points.service';
import { ProfilesService } from '../services/users/profiles.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const ID = uuidParam();
const POST_ID = uuidParam('Không tìm thấy bài đăng này.');

@Controller('community')
export class CommunityController {
  constructor(
    private readonly posts: CommunityPostsService,
    private readonly saves: CommunitySavesService,
    private readonly points: PointsService,
    private readonly profiles: ProfilesService,
  ) {}

  /** Điểm và huy hiệu; cùng quy tắc xem hồ sơ (chặn, chính sách hồ sơ). */
  @Get('users/:id/badges')
  async badges(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    await this.profiles.getProfile(user.id, id);
    return this.points.getBadges(id);
  }

  @Post('posts')
  create(@CurrentUser() user: SessionUser, @Body() body: CommunityPostInput | undefined) {
    return this.posts.create(user.id, body ?? {});
  }

  /** `kind` bắt buộc: mỗi mục một danh sách. */
  @Get('posts')
  list(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query() filter: CommunityFilterInput) {
    return this.posts.list(user.id, { ...filter, ...page });
  }

  @Get('courses')
  async courses(@CurrentUser() user: SessionUser, @Query('kind') kind: unknown) {
    return { items: await this.posts.courses(user.id, kind) };
  }

  // `mine` và `saved` phải đứng trước `:id`, không thì bị hiểu là mã bài.
  @Get('posts/mine')
  mine(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions) {
    return this.posts.mine(user.id, page);
  }

  @Get('posts/saved')
  saved(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions) {
    return this.posts.saved(user.id, page);
  }

  @Get('posts/:id')
  get(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.posts.get(user.id, id);
  }

  @Patch('posts/:id')
  update(
    @CurrentUser() user: SessionUser,
    @Param('id', POST_ID) id: string,
    @Body() body: CommunityPostInput | undefined,
  ) {
    return this.posts.update(user.id, id, body ?? {});
  }

  @Delete('posts/:id')
  @HttpCode(200)
  async remove(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    await this.posts.remove(user.id, id);
    return { ok: true };
  }

  @Post('posts/:id/done')
  @HttpCode(200)
  markDone(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.posts.markDone(user.id, id);
  }

  @Post('posts/:id/reopen')
  @HttpCode(200)
  reopen(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.posts.reopen(user.id, id);
  }

  @Post('posts/:id/save')
  @HttpCode(200)
  async save(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    await this.saves.save(user.id, id);
    return { saved: true };
  }

  @Delete('posts/:id/save')
  @HttpCode(200)
  async unsave(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    await this.saves.unsave(user.id, id);
    return { saved: false };
  }

  @Post('posts/:id/contact')
  @HttpCode(200)
  contact(@CurrentUser() user: SessionUser, @Param('id', POST_ID) id: string) {
    return this.posts.contact(user.id, id);
  }
}
