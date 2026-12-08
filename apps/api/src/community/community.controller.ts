import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { parseLimit } from '../chat/chat.controller';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { UsersService } from '../users/users.service';
import { BoardService } from './board.service';
import { PointsService } from './points.service';

const UUID = new ParseUUIDPipe({ exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.') });
type Body_ = Record<string, unknown> | undefined;

@Controller('community')
export class CommunityController {
  constructor(
    private readonly board: BoardService,
    private readonly points: PointsService,
    private readonly users: UsersService,
  ) {}

  /** Điểm và huy hiệu; cùng quy tắc xem hồ sơ (chặn, chính sách hồ sơ). */
  @Get('users/:id/badges')
  async badges(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.users.getProfile(user.id, id);
    return this.points.getBadges(id);
  }

  @Post('study-posts')
  createStudy(@CurrentUser() user: SessionUser, @Body() b: Body_) {
    return this.board.createStudyPost(user.id, { kind: b?.kind, courseId: b?.courseId, body: b?.body });
  }

  @Get('study-posts')
  listStudy(
    @CurrentUser() user: SessionUser,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('courseId') courseId?: string,
  ) {
    return this.board.listStudyPosts(user.id, { cursor: cursor || undefined, limit: parseLimit(limit), kind: kind || undefined, courseId: courseId || undefined });
  }

  @Patch('study-posts/:id')
  updateStudy(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() b: Body_) {
    return this.board.updateStudyPost(user.id, id, { body: b?.body, courseId: b?.courseId });
  }

  @Delete('study-posts/:id')
  @HttpCode(200)
  async removeStudy(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.board.deleteStudyPost(user.id, id);
    return { ok: true };
  }

  @Post('study-posts/:id/contact')
  @HttpCode(200)
  contactStudy(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.board.contactStudyPost(user.id, id);
  }

  @Post('classifieds')
  createClassified(@CurrentUser() user: SessionUser, @Body() b: Body_) {
    return this.board.createClassified(user.id, { kind: b?.kind, title: b?.title, body: b?.body });
  }

  @Get('classifieds')
  listClassifieds(@CurrentUser() user: SessionUser, @Query('cursor') cursor?: string, @Query('limit') limit?: string, @Query('kind') kind?: string) {
    return this.board.listClassifieds(user.id, { cursor: cursor || undefined, limit: parseLimit(limit), kind: kind || undefined });
  }

  @Patch('classifieds/:id')
  updateClassified(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() b: Body_) {
    return this.board.updateClassified(user.id, id, { title: b?.title, body: b?.body });
  }

  @Delete('classifieds/:id')
  @HttpCode(200)
  async removeClassified(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.board.deleteClassified(user.id, id);
    return { ok: true };
  }

  @Post('classifieds/:id/contact')
  @HttpCode(200)
  contactClassified(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.board.contactClassified(user.id, id);
  }
}
