import { expect, type Page } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({ path: resolve(__dirname, '../.env'), quiet: true });

/** Đăng nhập demo qua API; cookie phiên nằm trong context của trang. */
export async function loginDemo(page: Page, email = 'sv1@demo.test') {
  const staff = email.startsWith('admin@') || email.startsWith('mod@');
  const passcode = staff
    ? (process.env.DEMO_STAFF_PASSCODE ?? 'demo-staff-passcode')
    : (process.env.DEMO_PASSCODE ?? 'demo-passcode');
  const res = await page.request.post('/api/auth/demo', { data: { email, passcode } });
  if (!res.ok()) throw new Error(`Đăng nhập demo thất bại: ${res.status()} ${await res.text()}`);
}

/** Tiêu điểm còn ở trong nội dung trang, không rơi về đầu trang. */
export const expectFocusKept = (page: Page, what: string) =>
  expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('main')), what).toBe(true);
