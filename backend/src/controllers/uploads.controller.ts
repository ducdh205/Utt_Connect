import { Controller, Get, Header, Param, Post, Req, Res, StreamableFile, UseInterceptors } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CurrentUser } from '../middlewares/decorators';
import { SingleFileUpload, type UploadedFileInfo } from '../middlewares/file-upload';
import { type SessionUser } from '../services/auth/session.service';
import { AttachmentsService } from '../services/chat/attachments.service';
import { uuidParam } from '../utils/validation';

/** Ảnh bài đã xóa, hoặc của người vừa chặn nhau với mình, có thể còn trong trình duyệt của người từng xem tối đa từng này giây. */
const POST_IMAGE_MAX_AGE = 86_400;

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
  async content(
    @CurrentUser() user: SessionUser,
    @Param('id', UUID) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.attachments.open(user.id, id);
    if (file.cacheable) {
      res.setHeader('Cache-Control', `private, max-age=${POST_IMAGE_MAX_AGE}, immutable`);
      res.vary('Cookie'); // tài khoản khác trên cùng trình duyệt không dùng lại bản đã lưu
    }
    return new StreamableFile(file.stream, { type: file.mime, disposition: file.disposition, length: file.size });
  }
}
