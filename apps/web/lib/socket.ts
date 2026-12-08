import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/**
 * Socket dùng chung cho cả ứng dụng (cùng origin, đường dẫn /socket.io mặc định qua proxy).
 * Cookie `sid` đi kèm tự động. Mất mạng (sự kiện `offline`) thì ngắt hẳn để tin vào hàng đợi, có mạng lại thì nối lại.
 */
export function getSocket(): Socket {
  if (socket) return socket;
  const s = io({ withCredentials: true, reconnectionDelay: 500, reconnectionDelayMax: 5000 });
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => s.disconnect());
    window.addEventListener('online', () => {
      if (!s.connected) s.connect();
    });
  }
  socket = s;
  return s;
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}
