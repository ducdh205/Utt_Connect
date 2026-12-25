import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from './api';

/** Đăng ký service worker (xử lý Web Push). Không có hỗ trợ thì bỏ qua. */
export function registerServiceWorker(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

/** iPhone/iPad (kể cả iPadOS giả danh Mac) chỉ nhận Web Push khi app đã cài lên màn hình chính. */
function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration() {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  return (await registration()).pushManager.getSubscription();
}

export type PushState = 'ios-browser' | 'unsupported' | 'denied' | 'off' | 'on';

/**
 * Máy này có đang nhận thông báo của người đang đăng nhập không. Trình duyệt có đăng ký thì máy chủ mới là nơi trả lời,
 * và nếu đăng ký đó của đúng người này thì máy chủ gắn luôn vào phiên hiện tại, nên đăng nhập lại là tự nhận tiếp.
 */
async function resumePush(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'ios-browser';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = Notification.permission === 'granted' && (await currentSubscription());
  if (!sub) return 'off';
  const body = JSON.stringify({ endpoint: sub.endpoint });
  const { on } = await apiFetch<{ on: boolean }>('/push/resume', { method: 'POST', body });
  return on ? 'on' : 'off';
}

/**
 * Hỏi lại khi có mạng, khi quay lại ứng dụng (mặc định của thư viện) và khi socket nối lại. Hỏng thì chưa có `data`, tức là
 * chưa biết, khác với 'off'.
 */
export const pushQuery = queryOptions({ queryKey: ['push'], queryFn: resumePush });

/** Xin quyền, đăng ký với trình duyệt rồi gửi cho máy chủ. Người dùng từ chối quyền thì thôi. */
export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') return;
  const { publicKey } = await apiFetch<{ publicKey: string }>('/push/vapid-key');
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  await apiFetch('/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
}

/** Đã đăng xuất: máy này thôi nhận thông báo của người vừa thoát. Máy chủ tự xóa đăng ký khi gửi tới mà bị trả về. */
export async function dropSubscription(): Promise<void> {
  try {
    await (await currentSubscription())?.unsubscribe();
  } catch {
    // bỏ qua: đã thoát rồi, không giữ người dùng lại vì việc này
  }
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await apiFetch('/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) });
  await sub.unsubscribe();
}
