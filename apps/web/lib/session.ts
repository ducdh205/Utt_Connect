import { apiFetch } from './api';
import { clearOutbox } from './outbox';
import { resetSocket } from './socket';

/** Đăng xuất: gọi API, rồi bỏ socket và hàng đợi gửi lại của phiên này. */
export async function logout(): Promise<void> {
  await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
  resetSocket();
  await clearOutbox();
}
