import { apiFetch, ignoreExpiry } from './api';
import { clearOutbox } from './outbox';
import { resetSocket } from './socket';

/**
 * Đăng xuất chủ động: bỏ socket trước (máy chủ ngắt socket của phiên ngay khi xử lý đăng xuất, nếu còn nghe thì
 * trình xử lý "server ngắt" gọi /me, nhận 401 rồi chuyển cứng sang /login?next=<trang hiện tại>), rồi gọi API và
 * xóa hàng đợi gửi lại. Trong lúc này mọi 401 khác cũng bị bỏ qua. Cuối cùng chuyển trang thật (không dùng router) sang
 * /login để bỏ mọi thứ còn trong bộ nhớ: bấm Back không thấy lại nội dung bên trong. Hàm này không trả về, nên nút gọi
 * nó giữ trạng thái chờ tới lúc trang mới hiện ra.
 */
export async function logout(): Promise<never> {
  ignoreExpiry();
  resetSocket();
  await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
  await clearOutbox();
  window.location.replace('/login');
  return new Promise(() => undefined);
}
