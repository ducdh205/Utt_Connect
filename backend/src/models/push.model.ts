import { z } from 'zod';

/** Máy chủ đẩy của các trình duyệt (Chrome/Edge qua FCM, Firefox, Windows, Safari). Tên đúng bằng hoặc là tên miền con của mục bắt đầu bằng dấu chấm. */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
const PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

/** Chỉ nhận endpoint https tới dịch vụ đẩy đã biết: máy chủ không bao giờ POST tới địa chỉ tùy ý (SSRF vào mạng nội bộ). */
function isKnownPushEndpoint(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

export const subscribeSchema = z.object({
  endpoint: z
    .string({ error: 'Thiếu địa chỉ đăng ký thông báo.' })
    .url('Địa chỉ đăng ký thông báo không hợp lệ.')
    .max(2000)
    .refine(isKnownPushEndpoint, 'Địa chỉ đăng ký thông báo phải là https tới dịch vụ thông báo của trình duyệt.'),
  keys: z.object(
    {
      p256dh: z.string().min(1, 'Thiếu khóa đăng ký thông báo.'),
      auth: z.string().min(1, 'Thiếu khóa đăng ký thông báo.'),
    },
    { error: 'Thiếu khóa đăng ký thông báo.' },
  ),
});
