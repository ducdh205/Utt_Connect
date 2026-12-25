import { expect, type Page } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({ path: resolve(__dirname, '../.env'), quiet: true });

/**
 * Đăng nhập demo qua API; cookie phiên nằm trong context của trang. Rời trang đang mở trước: trang đó tự tải lại khi thấy
 * người khác đăng nhập (xem "đăng nhập đè ở thẻ khác" trong login.spec.ts), sẽ cắt ngang lần chuyển trang kế tiếp.
 */
export async function loginDemo(page: Page, email = 'sv1@demo.test') {
  const staff = email.startsWith('admin@') || email.startsWith('mod@');
  const passcode = staff
    ? (process.env.DEMO_STAFF_PASSCODE ?? 'demo-staff-passcode')
    : (process.env.DEMO_PASSCODE ?? 'demo-passcode');
  if (page.url() !== 'about:blank') await page.goto('about:blank');
  const res = await page.request.post('/api/auth/demo', { data: { email, passcode } });
  if (!res.ok()) throw new Error(`Đăng nhập demo thất bại: ${res.status()} ${await res.text()}`);
}

/** Tiêu điểm còn ở trong nội dung trang, không rơi về đầu trang. */
export const expectFocusKept = (page: Page, what: string) =>
  expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('main')), what).toBe(true);

/** Số thông báo chưa đọc, lấy từ API: khi bằng 0 thì không có chấm đếm trên chuông để đọc. */
export async function unreadCount(p: Page): Promise<number> {
  const res = await p.request.get('/api/notifications?limit=1');
  return ((await res.json()) as { unreadCount: number }).unreadCount;
}

/** Đọc hết: bộ thử chạy nhiều lượt thì chưa đọc dồn quá 99, chuông chỉ còn ghi "99+" nên không thấy tăng. */
export async function readAll(p: Page) {
  let cursor: string | null = null;
  do {
    const res = await p.request.get(`/api/notifications?limit=50${cursor ? `&cursor=${cursor}` : ''}`);
    const list = (await res.json()) as { items: { id: string; readAt: string | null }[]; nextCursor: string | null };
    for (const n of list.items) if (!n.readAt) await p.request.post(`/api/notifications/${n.id}/read`);
    cursor = list.nextCursor;
  } while (cursor && (await unreadCount(p)) > 0);
}
