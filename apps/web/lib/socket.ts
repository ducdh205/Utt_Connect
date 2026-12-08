import { io, type Socket } from 'socket.io-client';
import { apiFetch } from './api';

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
 * Server ngắt (đăng xuất, hết phiên): chỉ nối lại khi /me còn thành công.
 */
export function getSocket(): Socket {
  if (socket) return socket;
  const s = io({ withCredentials: true, reconnectionDelay: 500, reconnectionDelayMax: 5000 });
  s.on('disconnect', (reason) => {
    if (reason !== 'io server disconnect') return;
    apiFetch('/me')
      .then(() => {
        if (socket === s && !s.connected) s.connect();
      })
      .catch(() => undefined);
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
