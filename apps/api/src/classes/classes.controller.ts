import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { Roles } from '../common/decorators/roles';
import { AppError } from '../common/errors';
import { ClassesService } from './classes.service';
import { LifecycleService } from './lifecycle.service';
import { RosterService } from './roster.service';
import { buildRosterTemplate } from './roster.template';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.'),
});

@Controller('rosters')
@Roles('ADMIN', 'LECTURER')
export class RostersController {
  constructor(private readonly roster: RosterService) {}

  @Post('preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  preview(@CurrentUser() user: SessionUser, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new AppError(422, 'VALIDATION', 'Chưa chọn tệp Excel để tải lên.');
    return this.roster.previewRoster(file.buffer, user.id);
  }

  @Post(':id/apply')
  @HttpCode(200)
  async apply(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.roster.applyRoster(id, user.id);
    return { ok: true };
  }

  @Get('template')
  async template() {
    return new StreamableFile(await buildRosterTemplate(), {
      type: XLSX_MIME,
      disposition: 'attachment; filename="mau-danh-sach.xlsx"',
    });
  }
}

@Controller('sections')
export class SectionsController {
  constructor(
    private readonly classes: ClassesService,
    private readonly lifecycle: LifecycleService,
  ) {}

  @Post(':id/close')
  @HttpCode(200)
  async close(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.lifecycle.closeSection(id, user.id);
    return { ok: true, status: 'CLOSING' };
  }

  @Post(':id/reopen')
  @HttpCode(200)
  async reopen(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.lifecycle.reopenSection(id, user.id);
    return { ok: true, status: 'ACTIVE' };
  }

  @Get()
  list(@CurrentUser() user: SessionUser) {
    return this.classes.listMySections(user.id);
  }

  @Get(':id')
  async detail(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    const section = await this.classes.getSection(id);
    if (!(await this.classes.canViewSection(user.id, user.role, id))) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không thuộc lớp học phần này.');
    }
    return section;
  }

  @Get(':id/members')
  async members(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    const section = await this.classes.getSection(id);
    if (!(await this.classes.canViewSection(user.id, user.role, id))) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không thuộc lớp học phần này.');
    }
    return { items: section.members, nextCursor: null };
  }

  @Patch(':id/leader')
  @HttpCode(200)
  async leader(
    @CurrentUser() user: SessionUser,
    @Param('id', UUID) id: string,
    @Body() body: { userId?: unknown; isLeader?: unknown },
  ) {
    if (typeof body?.userId !== 'string' || typeof body?.isLeader !== 'boolean') {
      throw new AppError(422, 'VALIDATION', 'Cần có userId và isLeader (true/false).');
    }
    await this.classes.setLeader(user.id, id, body.userId, body.isLeader, user.role);
    return { ok: true };
  }
}

@Controller('courses')
export class CoursesController {
  constructor(private readonly classes: ClassesService) {}

  @Get(':id')
  detail(@Param('id', UUID) id: string) {
    return this.classes.getCourse(id);
  }
}
