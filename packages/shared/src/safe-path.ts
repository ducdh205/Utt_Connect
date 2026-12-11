const DUMMY_ORIGIN = 'http://app.invalid';

/**
 * Đường dẫn nội bộ an toàn để chuyển hướng (chặn open redirect qua `?next=`): phải bắt đầu bằng đúng một `/`,
 * không chứa ký tự điều khiển, khoảng trắng hay `\` (trình phân tích URL bỏ tab/xuống dòng nên `/\t/evil.com` thành `//evil.com`),
 * và sau khi phân giải phải còn cùng origin. Trả về `pathname + search + hash` đã chuẩn hóa, hoặc null.
 */
export function safeInternalPath(raw: string | null | undefined, origin: string = DUMMY_ORIGIN): string | null {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null;
  if (/[\u0000- \u007f-\u009f\\]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return null;
  }
  if (url.origin !== new URL(origin).origin) return null;
  return url.pathname + url.search + url.hash;
}
