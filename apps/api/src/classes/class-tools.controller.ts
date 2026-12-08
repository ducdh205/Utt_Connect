import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { ClassesService } from './classes.service';
import { DeadlinesService, type CreateDeadlineInput } from './deadlines.service';
import { GroupsService } from './groups.service';

const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.'),
});

/** Nhóm bài tập và hạn nộp của lớp học phần, cùng lịch tổng hợp `GET /deadlines`. */
@Controller()
export class ClassToolsController {
  constructor(
    private readonly classes: ClassesService,
    private readonly groups: GroupsService,
    private readonly deadlines: DeadlinesService,
  ) {}

  private async assertCanView(user: SessionUser, sectionId: string) {
    await this.classes.getSectionBrief(sectionId);
    if (!(await this.classes.canViewSection(user.id, user.role, sectionId))) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không thuộc lớp học phần này.');
    }
  }

  @Get('sections/:id/groups')
  async listGroups(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.assertCanView(user, id);
    return this.groups.listGroups(id);
  }

  @Post('sections/:id/groups')
  async createGroups(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { groups?: unknown }) {
    return { items: await this.groups.createGroups(id, user.id, body?.groups as never), nextCursor: null };
  }

  @Post('sections/:id/groups/random')
  @HttpCode(200)
  async randomGroups(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { size?: unknown }) {
    await this.classes.getSectionBrief(id);
    await this.groups.assertCanManage(id, user.id);
    return { items: await this.groups.randomGroups(id, Number(body?.size)), nextCursor: null };
  }

  @Get('sections/:id/deadlines')
  async listDeadlines(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.assertCanView(user, id);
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
