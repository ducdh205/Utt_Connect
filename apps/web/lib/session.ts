import { apiFetch, setLoggingOut } from './api';
import { clearOutbox } from './outbox';
import { resetSocket } from './socket';

/**
 * Đăng xuất chủ động: bỏ socket trước (máy chủ ngắt socket của phiên ngay khi xử lý đăng xuất, nếu còn nghe thì
 * trình xử lý "server ngắt" gọi /me, nhận 401 rồi chuyển cứng sang /login?next=<trang hiện tại>), rồi gọi API và
 * xóa hàng đợi gửi lại. Trong lúc này mọi 401 khác cũng bị bỏ qua; trang /login tắt cờ khi đã tới nơi.
 */
export async function logout(): Promise<void> {
  setLoggingOut(true);
  resetSocket();
  await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
  await clearOutbox();
}
