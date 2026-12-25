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
