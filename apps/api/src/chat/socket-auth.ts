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
