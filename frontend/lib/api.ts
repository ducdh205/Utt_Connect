import { safeInternalPath } from '@utt/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Thông báo lỗi từ API nếu có, không thì dùng câu dự phòng. */
export const errorMessage = (e: unknown, fallback: string): string => (e instanceof ApiError ? e.message : fallback);

const expiredHooks = new Set<() => void>();
let redirecting = false;
let loggingOut = false;

/**
 * Bật khi người dùng tự đăng xuất: 401 (hoặc socket bị từ chối) lúc đó là do chính việc đăng xuất, nên không chuyển
 * cứng sang /login?next=<trang hiện tại>; trang gọi đăng xuất tự chuyển về /login. Trang /login tắt cờ khi đã tới nơi.
 */
export function setLoggingOut(value: boolean): void {
  loggingOut = value;
}

/** Đăng ký việc dọn dẹp khi phiên mất (socket, hàng đợi gửi lại...). Trả về hàm hủy đăng ký. */
export function onSessionExpired(hook: () => void): () => void {
  expiredHooks.add(hook);
  return () => expiredHooks.delete(hook);
}

const deniedHooks = new Set<() => void>();

/** Đăng ký việc cần làm khi API trả 403 hoặc 404: trang đang mở có thể đã cũ. Trả về hàm hủy đăng ký. */
export function onAccessDenied(hook: () => void): () => void {
  deniedHooks.add(hook);
  return () => deniedHooks.delete(hook);
}

/** Đường dẫn nội bộ an toàn để quay lại sau khi đăng nhập (chặn chuyển sang trang ngoài, kể cả `//evil`, `/\evil`, `/<tab>/evil`). */
export function safeNext(raw: string | null | undefined): string | null {
  const path = safeInternalPath(raw, typeof window === 'undefined' ? undefined : window.location.origin);
  if (!path) return null;
  if (path === '/login' || path.startsWith('/login?') || path.startsWith('/login/')) return null;
  return path;
}

/**
 * Phiên đã mất (API trả 401 UNAUTHENTICATED hoặc socket bị từ chối): dọn socket và con trỏ hàng đợi của người dùng
 * (dữ liệu hàng đợi trong IndexedDB vẫn giữ), xóa cookie `sid` cũ, rồi chuyển hẳn sang /login?next=<trang hiện tại>.
 * Chuyển trang thật (không dùng router) để bỏ mọi bộ nhớ đệm truy vấn. Đang ở /login thì không làm gì (tránh vòng lặp).
 */
export function handleSessionExpired(): void {
  if (typeof window === 'undefined' || redirecting || loggingOut) return;
  const { pathname, search } = window.location;
  if (pathname === '/login' || pathname.startsWith('/login/')) return;
  redirecting = true;
  for (const hook of expiredHooks) {
    try {
      hook();
    } catch {
      // bỏ qua: vẫn phải chuyển về trang đăng nhập
    }
  }
  const next = pathname.startsWith('/pending') ? null : safeNext(pathname + search);
  const target = next && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
  void fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    .catch(() => undefined)
    .finally(() => window.location.replace(target));
}

const apiUrl = (path: string) => (path.startsWith('/api/') ? path : `/api${path.startsWith('/') ? '' : '/'}${path}`);

const networkError = () => new ApiError(0, 'NETWORK', 'Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.');

/** Đổi phản hồi lỗi thành ApiError, xử lý luôn việc mất phiên (401) và bị từ chối (403, 404). */
function responseError(url: string, status: number, text: string): ApiError {
  let code = 'INTERNAL';
  // 413 là proxy chặn trước khi tới API nên không có câu tiếng Việt kèm theo.
  let message =
    status === 413 ? 'Tệp quá lớn, hãy chọn tệp nhỏ hơn 50 MB.' : 'Đã xảy ra lỗi, hãy thử lại sau.';
  try {
    const body = JSON.parse(text) as { code?: string; message?: string };
    if (body.code) code = body.code;
    if (body.message) message = body.message;
  } catch {
    // Phản hồi không phải JSON (ví dụ lỗi từ proxy): giữ thông báo mặc định.
  }
  // /auth/* (đăng nhập sai mã, đăng xuất) tự xử lý 401 của mình.
  if (status === 401 && code === 'UNAUTHENTICATED' && !url.startsWith('/api/auth/')) handleSessionExpired();
  if (status === 403 || status === 404) for (const hook of deniedHooks) hook();
  return new ApiError(status, code, message);
}

/** Gọi API cùng origin (qua proxy). Lỗi trả về luôn là ApiError có message tiếng Việt. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = apiUrl(path);
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(url, { credentials: 'include', ...init, headers });
  } catch {
    throw networkError();
  }

  if (!res.ok) throw responseError(url, res.status, await res.text().catch(() => ''));

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Lâu chừng này mà lượt tải tệp không nhúc nhích thì coi như hỏng. */
const UPLOAD_STALL_MS = 60_000;

/**
 * Gửi tệp lên, báo phần trăm đã gửi. Dùng XMLHttpRequest vì fetch không cho biết tiến độ gửi; lỗi giống apiFetch.
 * Hủy bằng `signal`. Hủy hay quá giờ đều không chắc máy chủ chưa nhận xong tệp.
 */
export async function apiUpload<T>(
  path: string,
  body: FormData,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<T> {
  signal.throwIfAborted();
  const url = apiUrl(path);
  const xhr = new XMLHttpRequest();
  const abort = () => xhr.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(abort, UPLOAD_STALL_MS);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      xhr.open('POST', url);
      xhr.upload.onprogress = (e) => {
        alive();
        if (e.lengthComputable) onProgress(Math.floor((e.loaded / e.total) * 100));
      };
      xhr.onload = () => resolve();
      xhr.onerror = () => reject(networkError());
      xhr.onabort = () =>
        reject(new ApiError(0, 'TIMEOUT', 'Máy chủ không phản hồi. Hãy kiểm tra mạng và thử lại.'));
      signal.addEventListener('abort', abort);
      alive();
      xhr.send(body);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
  if (xhr.status < 200 || xhr.status >= 300) throw responseError(url, xhr.status, xhr.responseText);
  return JSON.parse(xhr.responseText) as T;
}
