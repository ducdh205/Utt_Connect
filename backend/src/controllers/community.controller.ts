import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, PageQuery } from '../middlewares/decorators';
import { type ClassifiedInput, type StudyPostInput } from '../models/community.model';
import { type SessionUser } from '../services/auth/session.service';
import { ClassifiedsService } from '../services/community/classifieds.service';
import { PointsService } from '../services/community/points.service';
import { StudyPostsService } from '../services/community/study-posts.service';
import { ProfilesService } from '../services/users/profiles.service';
import { type PageOptions } from '../utils/pagination';
import { uuidParam } from '../utils/validation';

const ID = uuidParam();

@Controller('community')
export class CommunityController {
  constructor(
    private readonly studyPosts: StudyPostsService,
    private readonly classifieds: ClassifiedsService,
    private readonly points: PointsService,
    private readonly profiles: ProfilesService,
  ) {}

  /** Điểm và huy hiệu; cùng quy tắc xem hồ sơ (chặn, chính sách hồ sơ). */
  @Get('users/:id/badges')
  async badges(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    await this.profiles.getProfile(user.id, id);
    return this.points.getBadges(id);
  }

  // ---------- tìm bạn học, gia sư ----------

  @Post('study-posts')
  createStudyPost(@CurrentUser() user: SessionUser, @Body() body: StudyPostInput | undefined) {
    return this.studyPosts.createStudyPost(user.id, body ?? {});
  }

  @Get('study-posts')
  listStudyPosts(
    @CurrentUser() user: SessionUser,
    @PageQuery() page: PageOptions,
    @Query('kind') kind?: string,
    @Query('courseId') courseId?: string,
  ) {
    return this.studyPosts.listStudyPosts(user.id, { ...page, kind, courseId });
  }

  @Patch('study-posts/:id')
  updateStudyPost(
    @CurrentUser() user: SessionUser,
    @Param('id', ID) id: string,
    @Body() body: StudyPostInput | undefined,
  ) {
    return this.studyPosts.updateStudyPost(user.id, id, body ?? {});
  }

  @Delete('study-posts/:id')
  @HttpCode(200)
  async deleteStudyPost(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    await this.studyPosts.deleteStudyPost(user.id, id);
    return { ok: true };
  }

  @Post('study-posts/:id/contact')
  @HttpCode(200)
  contactStudyPost(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    return this.studyPosts.contactStudyPost(user.id, id);
  }

  // ---------- rao vặt ----------

  @Post('classifieds')
  createClassified(@CurrentUser() user: SessionUser, @Body() body: ClassifiedInput | undefined) {
    return this.classifieds.createClassified(user.id, body ?? {});
  }

  @Get('classifieds')
  listClassifieds(@CurrentUser() user: SessionUser, @PageQuery() page: PageOptions, @Query('kind') kind?: string) {
    return this.classifieds.listClassifieds(user.id, { ...page, kind });
  }

  @Patch('classifieds/:id')
  updateClassified(
    @CurrentUser() user: SessionUser,
    @Param('id', ID) id: string,
    @Body() body: ClassifiedInput | undefined,
  ) {
    return this.classifieds.updateClassified(user.id, id, body ?? {});
  }

  @Delete('classifieds/:id')
  @HttpCode(200)
  async deleteClassified(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    await this.classifieds.deleteClassified(user.id, id);
    return { ok: true };
  }

  @Post('classifieds/:id/contact')
  @HttpCode(200)
  contactClassified(@CurrentUser() user: SessionUser, @Param('id', ID) id: string) {
    return this.classifieds.contactClassified(user.id, id);
  }
}
