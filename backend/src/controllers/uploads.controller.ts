import { Controller, Get, Header, Param, Post, Req, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { CurrentUser } from '../middlewares/decorators';
import { SingleFileUpload, type UploadedFileInfo } from '../middlewares/file-upload';
import { type SessionUser } from '../services/auth/session.service';
import { AttachmentsService } from '../services/chat/attachments.service';
import { uuidParam } from '../utils/validation';

const UUID = uuidParam('Không tìm thấy tệp này.');

@Controller()
export class UploadsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('uploads')
  @UseInterceptors(SingleFileUpload('file'))
  upload(@CurrentUser() user: SessionUser, @Req() req: Request & { file?: UploadedFileInfo }) {
    return this.attachments.upload(user.id, req.file);
  }

  @Get('attachments/:id/url')
  url(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    return this.attachments.urlFor(user.id, id);
  }

  /** API tự phát lại tệp (không đưa URL MinIO nội bộ ra trình duyệt); kiểm tra thành viên ở mỗi lần tải. */
  @Get('attachments/:id/content')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async content(@CurrentUser() user: SessionUser, @Param('id', UUID) id: string) {
    const file = await this.attachments.open(user.id, id);
    return new StreamableFile(file.stream, { type: file.mime, disposition: file.disposition, length: file.size });
  }
}
