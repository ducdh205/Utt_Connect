import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { SessionService, type SessionUser } from '../services/auth/session.service';
import { SafetyService } from '../services/moderation/safety.service';
import { AppError, forbidden } from '../utils/errors';
import { ALLOW_PENDING, IS_PUBLIC } from './decorators';
import { SESSION_COOKIE } from './session-cookie';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly safety: SafetyService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const sid = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const user = sid ? await this.sessions.get(sid) : null;
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Bạn chưa đăng nhập hoặc phiên đã hết hạn.');

    if (user.status === 'PENDING' && !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING, targets)) {
      throw forbidden('Tài khoản của bạn đang chờ quản trị viên duyệt.');
    }
    req.user = user;
    void this.safety.recordActivity(user.id); // chỉ thống kê, không chặn yêu cầu (recordActivity tự nuốt lỗi)
    return true;
  }
}
