import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, Roles } from '../middlewares/decorators';
import { type SessionUser } from '../services/auth/session.service';
import { ClassesService } from '../services/classes/classes.service';
import { LifecycleService } from '../services/classes/lifecycle.service';
import { RosterApplyService } from '../services/classes/roster-apply.service';
import { RosterPreviewService } from '../services/classes/roster-preview.service';
import { buildRosterTemplate } from '../services/classes/roster.template';
import { invalid } from '../utils/errors';
import { uuidParam } from '../utils/validation';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const UUID = uuidParam();

@Controller('rosters')
@Roles('ADMIN', 'LECTURER')
export class RostersController {
  constructor(
    private readonly previews: RosterPreviewService,
    private readonly applier: RosterApplyService,
  ) {}

  @Post('preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  preview(@CurrentUser() user: SessionUser, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw invalid('Chưa chọn tệp Excel để tải lên.');
    return this.previews.previewRoster(file.buffer, user.id);
  }

  @Post(':id/apply')
  @HttpCode(200)
  async apply(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.applier.applyRoster(id, user.id);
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
    await this.classes.assertCanView(user, id);
    return section;
  }

  @Get(':id/members')
  async members(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    const section = await this.classes.getSection(id);
    await this.classes.assertCanView(user, id);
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
      throw invalid('Cần có userId và isLeader (true/false).');
    }
    await this.classes.setLeader(user.id, id, body.userId, body.isLeader, user.role);
    return { ok: true };
  }
}

@Controller('courses')
export class CoursesController {
  constructor(private readonly classes: ClassesService) {}

  @Get()
  async search(@Query('q') q: unknown) {
    return { items: await this.classes.searchCourses(q) };
  }

  @Get(':id')
  detail(@Param('id', UUID) id: string) {
    return this.classes.getCourse(id);
  }
}
