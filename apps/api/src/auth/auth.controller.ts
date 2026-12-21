import { Controller, Get, HttpCode, Inject, Param, Post, Query, Req, Res, Body } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { Public } from '../common/decorators/public';
import { AppError } from '../common/errors';
import { SESSION_COOKIE } from '../common/guards/auth.guard';
import { ENV, type Env } from '../config/env';
import type { User } from '../generated/prisma/client';
import { toMe } from '../users/users.controller';
import { AuthService, isProvider } from './auth.service';
import { DemoLoginService } from './demo-login.service';
import { SESSION_TTL_SECONDS, SessionService } from './session.service';
import type { IdentityProvider } from './identity-keys';

const STATE_COOKIE = 'oauth_state';

function provider(raw: string): IdentityProvider {
  if (!isProvider(raw)) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nội dung yêu cầu.');
  return raw;
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly auth: AuthService,
    private readonly demo: DemoLoginService,
    private readonly sessions: SessionService,
  ) {}

  /** Cookie phiên: Secure khi APP_ORIGIN là https (qua tunnel), luôn HttpOnly và SameSite=Lax. */
  private cookieOptions(maxAgeSeconds: number, path = '/'): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.env.APP_ORIGIN.startsWith('https'),
      path,
      maxAge: maxAgeSeconds * 1000,
    };
  }

  private async startSession(res: Response, user: User) {
    if (user.status === 'LOCKED') throw new AppError(403, 'FORBIDDEN', 'Tài khoản của bạn đã bị khóa. Hãy liên hệ quản trị viên của trường.');
    const sid = await this.sessions.create(user.id);
    res.cookie(SESSION_COOKIE, sid, this.cookieOptions(SESSION_TTL_SECONDS));
  }

  /** Cho trang /login biết hiện hình thức đăng nhập nào. */
  @Public()
  @Get('config')
  config() {
    const e = this.env;
    return {
      demo: e.DEMO_MODE,
      google: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET && e.LECTURER_GOOGLE_DOMAIN),
      microsoft: !!(e.MS_CLIENT_ID && e.MS_CLIENT_SECRET && e.STUDENT_MS_TENANT_ID),
    };
  }

  @Public()
  @Post('demo')
  @HttpCode(200)
  async demoLogin(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const user = await this.demo.login(req.ip ?? 'unknown', body);
    await this.startSession(res, user);
    return { user: toMe(user) };
  }

  /** Công khai: phiên đã mất (demo:reset, hết hạn) thì vẫn xóa được cookie `sid` cũ để trình duyệt không kẹt ở trạng thái "có cookie nhưng 401". */
  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const sid = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (sid) await this.sessions.destroy(sid);
    res.clearCookie(SESSION_COOKIE, { ...this.cookieOptions(0), maxAge: undefined });
    return { ok: true };
  }

  @Public()
  @Get(':provider/start')
  async start(@Param('provider') raw: string, @Res() res: Response) {
    const { url, state } = await this.auth.startLogin(provider(raw));
    res.cookie(STATE_COOKIE, state, this.cookieOptions(600, '/api/auth'));
    res.redirect(url);
  }

  @Public()
  @Get(':provider/callback')
  async callback(
    @Param('provider') raw: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const p = provider(raw);
    const bound = (req.cookies as Record<string, string> | undefined)?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, { ...this.cookieOptions(0, '/api/auth'), maxAge: undefined });
    if (!code || !state || state !== bound) return res.redirect('/login?error=state');
    try {
      const user = await this.auth.completeLogin(p, code, state);
      await this.startSession(res, user);
      return res.redirect(user.status === 'PENDING' ? '/pending' : '/');
    } catch (e) {
      const reason = e instanceof AppError && e.status === 403 ? 'forbidden' : e instanceof AppError && e.status === 404 ? 'disabled' : 'failed';
      return res.redirect(`/login?error=${reason}`);
    }
  }
}
