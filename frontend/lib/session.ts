import { ApiError, apiFetch, ignoreExpiry } from './api';
import { clearOutbox } from './outbox';
import { dropSubscription } from './push';
import { resetSocket } from './socket';

let leaving: Promise<never> | null = null;

/**
 * Đăng xuất chủ động; đang đăng xuất mà gọi nữa thì vẫn là lượt đó. Máy chủ chưa nhận (mất mạng, lỗi) thì ném lỗi và giữ
 * nguyên mọi thứ, vì người dùng vẫn đang đăng nhập. Nhận rồi mới bỏ socket, hàng đợi gửi lại, thông báo đẩy của máy này,
 * và chuyển trang thật (không dùng router) sang /login để bỏ mọi thứ còn trong bộ nhớ: bấm Back không thấy lại nội dung
 * bên trong. Xong thì hàm không trả về, nên nút gọi nó giữ trạng thái chờ tới lúc trang mới hiện ra.
 */
export function logout(): Promise<never> {
  leaving ??= leave().finally(() => (leaving = null));
  return leaving;
}

async function leave(): Promise<never> {
  ignoreExpiry(true);
  try {
    await apiFetch('/auth/logout', { method: 'POST', signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    // 401: phiên đã hết từ trước, coi như đã thoát.
    if (!(e instanceof ApiError && e.status === 401)) {
      ignoreExpiry(false);
      throw e;
    }
  }
  resetSocket();
  await clearOutbox();
  // Đã thoát rồi, không bắt người dùng chờ lâu vì việc này.
  await Promise.race([dropSubscription(), new Promise((done) => setTimeout(done, 2000))]);
  window.location.replace('/login');
  return new Promise(() => undefined);
}
