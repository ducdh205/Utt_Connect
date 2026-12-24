import { type CallHandler, type ExecutionContext, Inject, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { mergeMap } from 'rxjs';
import { ENV, type Env } from '../config/env';
import { SessionService, type SessionUser } from '../services/auth/session.service';
import { setSessionCookie } from './session-cookie';

/**
 * Còn dùng thì phiên tự gia hạn. Làm sau khi xử lý xong yêu cầu, ngay trước khi trả lời: phiên bị hủy giữa chừng thì phản
 * hồi không đặt lại cookie cũ, và yêu cầu bị từ chối ở bước kiểm quyền thì không gia hạn.
 */
@Injectable()
export class SessionRenewalInterceptor implements NestInterceptor {
  constructor(
    private readonly sessions: SessionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const res = ctx.switchToHttp().getResponse<Response>();
    return next.handle().pipe(
      mergeMap(async (body: unknown) => {
        // Phản hồi đã gửi đi (tải tệp) thì không còn đặt được cookie, để yêu cầu sau gia hạn.
        if (req.user && !res.headersSent) {
          const renewed = await this.sessions.touch(req.user, req.headers['user-agent']).catch(() => false);
          if (renewed && !res.headersSent) setSessionCookie(res, this.env, req.user.sid);
        }
        return body;
      }),
    );
  }
}
