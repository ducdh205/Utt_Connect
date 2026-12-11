import { CallHandler, ExecutionContext, Injectable, NestInterceptor, type Type } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import { AppError } from './errors';

export const MAX_UPLOAD_BYTES = 52_428_800;

export interface UploadedFileInfo {
  originalname: string;
  buffer: Buffer;
  size: number;
}

/**
 * Nhận một tệp multipart vào bộ nhớ (`req.file`). Khác FileInterceptor của Nest: LIMIT_FILE_SIZE thành
 * 422 FILE_TOO_LARGE (Nest đổi thành 413), và tên tệp đọc theo UTF-8.
 */
export function SingleFileUpload(field: string, maxBytes = MAX_UPLOAD_BYTES): Type<NestInterceptor> {
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1 }, defParamCharset: 'utf8' }).single(field);

  @Injectable()
  class SingleFileUploadInterceptor implements NestInterceptor {
    async intercept(ctx: ExecutionContext, next: CallHandler) {
      const http = ctx.switchToHttp();
      await new Promise<void>((resolve, reject) => {
        upload(http.getRequest<Request>(), http.getResponse<Response>(), (err: unknown) => {
          if (!err) return resolve();
          if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
            return reject(new AppError(422, 'FILE_TOO_LARGE', 'Tệp vượt quá 50 MB'));
          }
          if (err instanceof MulterError) return reject(new AppError(422, 'VALIDATION', 'Tệp tải lên không hợp lệ.'));
          reject(err);
        });
      });
      return next.handle();
    }
  }
  return SingleFileUploadInterceptor;
}
