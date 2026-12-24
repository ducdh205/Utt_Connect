import type { CookieOptions, Response } from 'express';
import type { Env } from '../config/env';
import { SESSION_TTL_SECONDS } from '../services/auth/session.service';

export const SESSION_COOKIE = 'sid';

/** Secure khi APP_ORIGIN là https (qua tunnel), luôn HttpOnly và SameSite=Lax. */
export const cookieOptions = (env: Env, maxAgeSeconds: number, path = '/'): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: env.APP_ORIGIN.startsWith('https'),
  path,
  maxAge: maxAgeSeconds * 1000,
});

/** Cookie phiên, dùng cho cả lúc đăng nhập lẫn lúc gia hạn. */
export const setSessionCookie = (res: Response, env: Env, sid: string) =>
  res.cookie(SESSION_COOKIE, sid, cookieOptions(env, SESSION_TTL_SECONDS));
