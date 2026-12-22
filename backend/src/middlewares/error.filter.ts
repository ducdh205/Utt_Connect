import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ErrorBody } from '@utt/shared';
import type { Response } from 'express';
import { AppError, errorStack } from '../utils/errors';

const BY_STATUS: Record<number, ErrorBody> = {
  400: { code: 'VALIDATION', message: 'Yêu cầu không hợp lệ.' },
  401: { code: 'UNAUTHENTICATED', message: 'Bạn chưa đăng nhập.' },
  403: { code: 'FORBIDDEN', message: 'Bạn không có quyền thực hiện thao tác này.' },
  404: { code: 'NOT_FOUND', message: 'Không tìm thấy nội dung yêu cầu.' },
  409: { code: 'CONFLICT', message: 'Trạng thái hiện tại không cho phép thao tác này.' },
  413: { code: 'VALIDATION', message: 'Dữ liệu gửi lên quá lớn.' },
  422: { code: 'VALIDATION', message: 'Dữ liệu không hợp lệ.' },
  429: { code: 'RATE_LIMITED', message: 'Bạn thao tác quá nhiều lần, hãy thử lại sau.' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'Hệ thống tạm thời chưa sẵn sàng.' },
};
const INTERNAL_BODY: ErrorBody = { code: 'INTERNAL', message: 'Đã có lỗi xảy ra, vui lòng thử lại' };

/** Mã HTTP của lỗi do Nest hoặc body-parser (JSON hỏng, quá lớn) ném ra; null nếu là lỗi ngoài dự kiến. */
function httpStatusOf(e: unknown): number | null {
  if (e instanceof HttpException) return e.getStatus();
  const { status, statusCode } = (e ?? {}) as { status?: unknown; statusCode?: unknown };
  const code = status ?? statusCode;
  return typeof code === 'number' && code >= 400 && code < 500 ? code : null;
}

/** Đổi mọi lỗi thành `{ code, message }` tiếng Việt; lỗi ngoài dự kiến thì ghi log và trả 500. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof AppError) {
      res.status(exception.status).json({ code: exception.code, message: exception.message } satisfies ErrorBody);
      return;
    }
    const status = httpStatusOf(exception);
    if (status) {
      res.status(status).json(BY_STATUS[status] ?? (status < 500 ? BY_STATUS[400] : INTERNAL_BODY));
      return;
    }
    this.logger.error(errorStack(exception));
    res.status(500).json(INTERNAL_BODY);
  }
}
