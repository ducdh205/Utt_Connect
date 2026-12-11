import { SessionService, type SessionUser } from '../auth/session.service';

export const SESSION_COOKIE_NAME = 'sid';

/** Lấy giá trị cookie `sid` từ header Cookie của handshake. */
export function sidFromCookieHeader(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== SESSION_COOKIE_NAME) continue;
    const raw = part.slice(i + 1).trim();
    try {
      return decodeURIComponent(raw) || null;
    } catch {
      return raw || null;
    }
  }
  return null;
}

/** Xác thực handshake: phải có phiên hợp lệ và tài khoản không ở trạng thái PENDING. */
export async function authenticateHandshake(sessions: SessionService, cookieHeader: string | undefined): Promise<SessionUser | null> {
  const sid = sidFromCookieHeader(cookieHeader);
  if (!sid) return null;
  const user = await sessions.get(sid);
  if (!user || user.status === 'PENDING') return null;
  return user;
}

/** Origin (nếu có) phải là APP_ORIGIN; khi DEMO_MODE thì cho thêm localhost:8080 và :3000. Không có Origin (client không phải trình duyệt) thì cho qua. */
export function isAllowedOrigin(origin: string | undefined, env: { APP_ORIGIN: string; DEMO_MODE?: boolean }): boolean {
  if (!origin) return true;
  const allowed = new Set([env.APP_ORIGIN.replace(/\/$/, '')]);
  if (env.DEMO_MODE) ['http://localhost:8080', 'http://localhost:3000'].forEach((o) => allowed.add(o));
  return allowed.has(origin.replace(/\/$/, ''));
}
