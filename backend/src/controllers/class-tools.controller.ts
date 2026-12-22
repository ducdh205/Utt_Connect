import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../middlewares/decorators';
import { type CreateDeadlineInput } from '../models/class.model';
import { type SessionUser } from '../services/auth/session.service';
import { ClassesService } from '../services/classes/classes.service';
import { DeadlinesService } from '../services/classes/deadlines.service';
import { GroupsService } from '../services/classes/groups.service';
import { uuidParam } from '../utils/validation';

const UUID = uuidParam();

/** Nhóm bài tập và hạn nộp của lớp học phần, cùng lịch tổng hợp `GET /deadlines`. */
@Controller()
export class ClassToolsController {
  constructor(
    private readonly classes: ClassesService,
    private readonly groups: GroupsService,
    private readonly deadlines: DeadlinesService,
  ) {}

  @Get('sections/:id/groups')
  async listGroups(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.classes.getSectionBrief(id); // 404 nếu lớp không tồn tại
    await this.classes.assertCanView(user, id);
    return this.groups.listGroups(id);
  }

  @Post('sections/:id/groups')
  async createGroups(
    @CurrentUser() user: SessionUser,
    @Param('id', UUID) id: string,
    @Body() body: { groups?: unknown },
  ) {
    return { items: await this.groups.createGroups(id, user.id, body?.groups as never), nextCursor: null };
  }

  @Post('sections/:id/groups/random')
  @HttpCode(200)
  async randomGroups(
    @CurrentUser() user: SessionUser,
    @Param('id', UUID) id: string,
    @Body() body: { size?: unknown },
  ) {
    await this.classes.getSectionBrief(id);
    await this.groups.assertCanManage(id, user.id);
    return { items: await this.groups.randomGroups(id, Number(body?.size)), nextCursor: null };
  }

  @Get('sections/:id/deadlines')
  async listDeadlines(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.classes.getSectionBrief(id); // 404 nếu lớp không tồn tại
    await this.classes.assertCanView(user, id);
    return this.deadlines.listForSection(id);
  }

  @Post('sections/:id/deadlines')
  createDeadline(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.deadlines.createDeadline(id, user.id, (body ?? {}) as CreateDeadlineInput);
  }

  @Get('deadlines')
  mine(@CurrentUser() user: SessionUser) {
    return this.deadlines.listMine(user.id);
  }
}
