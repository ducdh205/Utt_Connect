import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { AppErrorStatus, ErrorBody, ErrorCode } from '@utt/shared';

export class AppError extends Error {
  constructor(
    public readonly status: AppErrorStatus,
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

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

function clientStatus(e: unknown): number | null {
  const status = (e as { status?: unknown; statusCode?: unknown } | null)?.status ?? (e as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof AppError) {
      res.status(exception.status).json({ code: exception.code, message: exception.message } satisfies ErrorBody);
      return;
    }
    // HttpException của Nest hoặc lỗi 4xx của body-parser (JSON hỏng, quá lớn): dùng thông báo tiếng Việt theo mã.
    const status = exception instanceof HttpException ? exception.getStatus() : clientStatus(exception);
    if (status) {
      res.status(status).json(BY_STATUS[status] ?? (status < 500 ? BY_STATUS[400] : INTERNAL_BODY));
      return;
    }
    this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    res.status(500).json(INTERNAL_BODY);
  }
}
