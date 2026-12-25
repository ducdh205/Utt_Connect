import type { Socket } from 'socket.io';
import { SessionService, type SessionUser } from '../auth/session.service';

const SESSION_COOKIE_NAME = 'sid';

/** Lấy giá trị cookie `sid` từ header Cookie của handshake. */
function sidFromCookieHeader(header: string | undefined): string | null {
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

/**
 * Xác thực handshake: phải có phiên hợp lệ và tài khoản không ở trạng thái PENDING. Trang cho biết đang hiện ai (`userId`)
 * thì phiên phải của đúng người đó: thẻ cũ không được lặng lẽ nối thành người vừa đăng nhập ở thẻ khác.
 */
export async function authenticateHandshake(
  sessions: SessionService,
  { headers, auth }: Pick<Socket['handshake'], 'headers' | 'auth'>,
): Promise<SessionUser | null> {
  const sid = sidFromCookieHeader(headers.cookie);
  if (!sid) return null;
  const user = await sessions.get(sid);
  if (!user || user.status === 'PENDING') return null;
  if (auth.userId && auth.userId !== user.id) return null;
  return user;
}

/** Origin (nếu có) phải là APP_ORIGIN; khi DEMO_MODE thì cho thêm localhost:8080 và :3000. Không có Origin (client không phải trình duyệt) thì cho qua. */
export function isAllowedOrigin(origin: string | undefined, env: { APP_ORIGIN: string; DEMO_MODE?: boolean }): boolean {
  if (!origin) return true;
  const allowed = new Set([env.APP_ORIGIN.replace(/\/$/, '')]);
  if (env.DEMO_MODE) ['http://localhost:8080', 'http://localhost:3000'].forEach((o) => allowed.add(o));
  return allowed.has(origin.replace(/\/$/, ''));
}
