import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import type { SessionUser } from '../auth/session.service';
import { CurrentUser } from '../common/decorators/current-user';
import { AppError } from '../common/errors';
import { SingleFileUpload, type UploadedFileInfo } from '../common/file-upload';
import { DocumentsService } from './documents.service';

const UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài liệu này.'),
});
const COURSE_UUID = new ParseUUIDPipe({
  exceptionFactory: () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy môn học này.'),
});
const str = (v: unknown) => (typeof v === 'string' ? v : '');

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
      { courseId: str(b.courseId), sectionId: str(b.sectionId) || null, title: str(b.title), visibility: str(b.visibility) as 'SECTION' | 'COURSE' },
      req.file,
    );
    return { id: doc.id, title: doc.title, mime: doc.mime, size: doc.size, visibility: doc.visibility, sectionId: doc.sectionId, courseId: doc.courseId };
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
  async visibility(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string, @Body() body: { visibility?: unknown }) {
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
