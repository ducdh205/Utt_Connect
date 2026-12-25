import { io, type Socket } from 'socket.io-client';
import { handleSessionExpired, onSessionExpired, pageOwner } from './api';

let socket: Socket | null = null;

function onOffline() {
  socket?.disconnect();
}
function onOnline() {
  if (socket && !socket.connected) socket.connect();
}
let windowHooked = false;

/**
 * Socket dùng chung cho cả ứng dụng (cùng origin, đường dẫn /socket.io mặc định qua proxy).
 * Cookie `sid` đi kèm tự động. Mất mạng (sự kiện `offline`) thì ngắt hẳn để tin vào hàng đợi, có mạng lại thì nối lại.
 * Lần nối nào cũng nói rõ trang đang hiện ai; máy chủ từ chối nếu phiên đã hết hoặc là của người khác.
 */
export function getSocket(): Socket {
  if (socket) return socket;
  const s = io({
    withCredentials: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    auth: (send) => send({ userId: pageOwner() }),
  });
  const reconnect = () => {
    if (socket === s && !s.connected) s.connect();
  };
  // Bị từ chối vì phiên: xử lý như khi API trả 401; vẫn người đó (vừa đăng nhập lại ở thẻ khác) thì nối lại.
  // Lỗi khác (vd. HANDSHAKE_FAILED do lỗi nội bộ): không đăng xuất, socket.io tự nối lại.
  s.on('connect_error', (err) => {
    if (err.message === 'UNAUTHENTICATED') void handleSessionExpired().then((same) => same && reconnect());
  });
  // Server ngắt (đăng xuất, hết phiên) thì socket.io không tự nối lại: thử nối để biết phiên còn không.
  s.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') reconnect();
  });
  if (!windowHooked && typeof window !== 'undefined') {
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    windowHooked = true;
  }
  socket = s;
  return s;
}

/** Đảm bảo socket đang (hoặc sắp) nối; dùng khi vào khu vực đã đăng nhập. */
export function ensureConnected(): Socket {
  const s = getSocket();
  if (s.disconnected && isOnline()) s.connect();
  return s;
}

// Phiên mất: bỏ socket cũ (lần đăng nhập sau tạo socket mới với cookie mới).
onSessionExpired(() => resetSocket());

/** Đăng xuất: bỏ hẳn socket cũ để lần đăng nhập sau tạo socket mới với cookie mới. */
export function resetSocket(): void {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}
