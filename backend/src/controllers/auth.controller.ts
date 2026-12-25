import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../config/env';
import type { User } from '../generated/prisma/client';
import { Public } from '../middlewares/decorators';
import { cookieOptions, SESSION_COOKIE, setSessionCookie } from '../middlewares/session-cookie';
import { toMe } from '../models/user.model';
import { AuthService, isProvider } from '../services/auth/auth.service';
import { DemoLoginService } from '../services/auth/demo-login.service';
import { type IdentityProvider } from '../services/auth/identity-keys';
import { SessionService } from '../services/auth/session.service';
import { AppError, forbidden, notFound } from '../utils/errors';

const STATE_COOKIE = 'oauth_state';

function provider(raw: string): IdentityProvider {
  if (!isProvider(raw)) throw notFound('Không tìm thấy nội dung yêu cầu.');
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

  /** Mọi cách đăng nhập đều qua đây. Trình duyệt còn phiên cũ thì phiên đó chỉ bị hủy khi phiên mới đã có. */
  private async startSession(req: Request, res: Response, user: User) {
    if (user.status === 'LOCKED')
      throw forbidden('Tài khoản của bạn đã bị khóa. Hãy liên hệ quản trị viên của trường.');
    const sid = await this.sessions.create(user.id, req.headers['user-agent']);
    const old = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (old) await this.sessions.destroy(old, user.id);
    setSessionCookie(res, this.env, sid);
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
    await this.startSession(req, res, user);
    return { user: toMe(user) };
  }

  /** Người dùng bấm Đăng xuất. Công khai: phiên đã mất từ trước thì vẫn thoát được. */
  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const sid = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (sid) await this.sessions.destroy(sid);
    this.clearSessionCookie(res);
    return { ok: true };
  }

  /**
   * Trang tự thấy hết phiên thì hỏi ở đây. Phiên trong cookie đã mất (demo:reset, hết hạn): xóa cookie để trình duyệt không
   * kẹt ở trạng thái "có cookie nhưng 401". Còn sống, tức thẻ khác vừa đăng nhập: cho biết là ai, không đụng tới gì.
   */
  @Public()
  @Post('expired')
  @HttpCode(200)
  async expired(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const sid = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const user = sid ? await this.sessions.get(sid) : null;
    if (!user) this.clearSessionCookie(res);
    return { user: user && { id: user.id, status: user.status } };
  }

  private clearSessionCookie(res: Response) {
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(this.env, 0), maxAge: undefined });
  }

  @Public()
  @Get(':provider/start')
  async start(@Param('provider') raw: string, @Res() res: Response) {
    const { url, state } = await this.auth.startLogin(provider(raw));
    res.cookie(STATE_COOKIE, state, cookieOptions(this.env, 600, '/api/auth'));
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
    res.clearCookie(STATE_COOKIE, { ...cookieOptions(this.env, 0, '/api/auth'), maxAge: undefined });
    if (!code || !state || state !== bound) return res.redirect('/login?error=state');
    try {
      const user = await this.auth.completeLogin(p, code, state);
      await this.startSession(req, res, user);
      return res.redirect(user.status === 'PENDING' ? '/pending' : '/');
    } catch (e) {
      const status = e instanceof AppError ? e.status : null;
      const reason = status === 403 ? 'forbidden' : status === 404 ? 'disabled' : 'failed';
      return res.redirect(`/login?error=${reason}`);
    }
  }
}
