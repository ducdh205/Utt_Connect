import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../middlewares/decorators';
import { SingleFileUpload, type UploadedFileInfo } from '../middlewares/file-upload';
import { type SessionUser } from '../services/auth/session.service';
import { DocumentsService } from '../services/documents/documents.service';
import { uuidParam } from '../utils/validation';

const UUID = uuidParam('Không tìm thấy tài liệu này.');
const COURSE_UUID = uuidParam('Không tìm thấy môn học này.');
const textOf = (v: unknown) => (typeof v === 'string' ? v : '');

@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('courses/:id/documents')
  list(@CurrentUser() user: SessionUser, @Param('id', COURSE_UUID) id: string, @Query('sectionId') sectionId?: string) {
    return this.documents.listForCourse(user.id, id, sectionId || undefined);
  }

  @Post('documents')
  @UseInterceptors(SingleFileUpload('file'))
  async upload(@CurrentUser() user: SessionUser, @Req() req: Request & { file?: UploadedFileInfo }) {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const doc = await this.documents.uploadDocument(
      user.id,
      {
        courseId: textOf(b.courseId),
        sectionId: textOf(b.sectionId) || null,
        title: textOf(b.title),
        visibility: textOf(b.visibility) as 'SECTION' | 'COURSE',
      },
      req.file,
    );
    return {
      id: doc.id,
      title: doc.title,
      mime: doc.mime,
      size: doc.size,
      visibility: doc.visibility,
      sectionId: doc.sectionId,
      courseId: doc.courseId,
    };
  }

  @Get('documents/:id/url')
  url(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.documents.urlFor(user.id, id);
  }

  /** API tự phát lại tệp (không đưa URL MinIO ra trình duyệt); kiểm quyền ở mỗi lần tải. */
  @Get('documents/:id/content')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async content(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    const file = await this.documents.open(user.id, id);
    return new StreamableFile(file.stream, { type: file.mime, disposition: file.disposition, length: file.size });
  }

  @Put('documents/:id/rating')
  async rate(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { stars?: unknown }) {
    return this.documents.rate(user.id, id, body?.stars as number);
  }

  @Patch('documents/:id')
  async visibility(
    @CurrentUser() user: SessionUser,
    @Param('id', UUID) id: string,
    @Body() body: { visibility?: unknown },
  ) {
    const d = await this.documents.setVisibility(user.id, id, body?.visibility as 'SECTION' | 'COURSE');
    return { id: d.id, visibility: d.visibility };
  }

  @Delete('documents/:id')
  @HttpCode(200)
  async remove(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    await this.documents.removeDocument(user.id, id);
    return { ok: true };
  }
}
