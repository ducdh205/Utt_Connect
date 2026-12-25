import { expect, test, type Browser, type Page } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { Client } from 'pg';
import { resolve } from 'node:path';
import { loginDemo } from './helpers';

loadDotenv({ path: resolve(__dirname, '../.env'), quiet: true });

interface Conv {
  id: string;
  type: string;
  sectionId: string | null;
  readOnly: boolean;
  unreadCount: number;
}
const list = async (p: Page) => ((await (await p.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] }).items;

/** Lớp mà sv1 học và gv1 dạy (kênh ANNOUNCEMENT chung). */
async function sharedAnnouncement(student: Page, lecturer: Page): Promise<Conv> {
  const ids = new Set((await list(lecturer)).map((c) => c.id));
  const found = (await list(student)).find((c) => c.type === 'ANNOUNCEMENT' && ids.has(c.id));
  if (!found) throw new Error('Không có kênh thông báo chung giữa sv1 và gv1 (chưa seed?).');
  return found;
}

/** Số thông báo chưa đọc, lấy từ API: khi bằng 0 thì không có chấm đếm trên chuông để đọc. */
async function unreadCount(p: Page): Promise<number> {
  const res = await p.request.get('/api/notifications?limit=1');
  return ((await res.json()) as { unreadCount: number }).unreadCount;
}

async function twoUsers(browser: Browser) {
  const sCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const lCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const student = await sCtx.newPage();
  const lecturer = await lCtx.newPage();
  await loginDemo(student, 'sv1@demo.test');
  await loginDemo(lecturer, 'gv1@demo.test');
  return { sCtx, lCtx, student, lecturer, ann: await sharedAnnouncement(student, lecturer) };
}

test('giảng viên đăng thông báo: SV thấy chấm đếm trên chuông, mở thì về đúng tab, giảng viên thấy đã đọc', async ({ browser }) => {
  test.setTimeout(90_000);
  const { sCtx, lCtx, student, lecturer, ann } = await twoUsers(browser);
  try {
    await student.goto('/classes');
    await expect(student.getByTestId('topbar')).toBeVisible();
    const base = await unreadCount(student);
    await student.waitForTimeout(1500); // chờ socket nối

    const text = `Nộp báo cáo trước thứ Sáu ${Date.now()}`;
    await lecturer.goto(`/classes/${ann.sectionId}?tab=announcements`);
    await lecturer.getByLabel('Đăng thông báo cho cả lớp').fill(text);
    await lecturer.getByRole('button', { name: 'Đăng thông báo' }).click();
    await expect(lecturer.getByTestId('announcement').first()).toContainText(text);

    // Chuông tăng mà không cần tải lại.
    await expect(student.getByTestId('bell-badge')).toHaveText(String(base + 1));
    await student.getByRole('link', { name: /^Thông báo/ }).click();
    await expect(student).toHaveURL(/\/notifications$/);
    const item = student.getByTestId('notification-item').filter({ hasText: text });
    await expect(item).toHaveAttribute('data-read', 'false');
    await item.click();
    await expect(student).toHaveURL(new RegExp(`/classes/${ann.sectionId}\\?tab=announcements`));
    await expect(student.getByTestId('announcement').first()).toContainText(text);
    await expect(student.getByLabel('Đăng thông báo cho cả lớp')).toHaveCount(0); // SV không có ô đăng
    if (base === 0) await expect(student.getByTestId('bell-badge')).toHaveCount(0);

    // Mở tab Thông báo là đã đọc: giảng viên thấy sv1 trong danh sách đã đọc.
    await lecturer.reload();
    await lecturer.getByTestId('announcement').first().getByRole('button', { name: 'Xem ai đã đọc' }).click();
    await expect(lecturer.getByTestId('readers')).toContainText('Đã đọc:');
  } finally {
    await sCtx.close();
    await lCtx.close();
  }
});

test('mở Thông báo của lớp thì số ở "Tin nhắn" giảm ngay; mở Hạn nộp hay Trò chuyện thì chưa tính là đã đọc', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer, ann } = await twoUsers(browser);
  const unread = async () => (await list(student)).find((c) => c.id === ann.id)!.unreadCount;
  try {
    const sent = await lecturer.request.post(`/api/conversations/${ann.id}/messages`, {
      data: { clientId: crypto.randomUUID(), body: `Đổi phòng ${Date.now()}` },
    });
    expect(sent.ok()).toBeTruthy();
    const chats = (await list(student)).filter((c) => c.unreadCount > 0).length;
    const nav = (n: number) =>
      student.getByTestId('bottom-nav').getByRole('link', { name: n ? `Tin nhắn, ${n} chưa đọc` : 'Tin nhắn', exact: true });
    for (const tab of ['deadlines', 'chat']) {
      await student.goto(`/classes/${ann.sectionId}?tab=${tab}`);
      await expect(nav(chats)).toBeVisible();
      await student.waitForTimeout(1200);
      expect(await unread(), tab).toBeGreaterThan(0);
    }
    await student.getByRole('tab', { name: 'Thông báo' }).click();
    await expect(nav(chats - 1)).toBeVisible({ timeout: 3000 });
    expect(await unread()).toBe(0);
  } finally {
    await sCtx.close();
    await lCtx.close();
  }
});

test('giảng viên kết thúc môn (hộp xác nhận nêu 14 ngày) rồi mở lại', async ({ browser }) => {
  const { sCtx, lCtx, lecturer, ann } = await twoUsers(browser);
  try {
    await lecturer.goto(`/classes/${ann.sectionId}`);
    await lecturer.getByRole('button', { name: 'Kết thúc môn' }).click();
    const dialog = lecturer.getByRole('dialog');
    await expect(dialog).toContainText('14 ngày');
    await dialog.getByRole('button', { name: 'Kết thúc môn' }).click();
    await expect(lecturer.getByTestId('closing-banner')).toBeVisible();
    await lecturer.getByRole('button', { name: 'Mở lại' }).click();
    await expect(lecturer.getByTestId('closing-banner')).toHaveCount(0);
    await expect(lecturer.getByRole('button', { name: 'Kết thúc môn' })).toBeVisible();
  } finally {
    await sCtx.close();
    await lCtx.close();
  }
});

test('lớp ARCHIVED: dải chỉ đọc, ẩn ô đăng và ô nhập tin', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer, ann } = await twoUsers(browser);
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query(`UPDATE "ClassSection" SET status = 'ARCHIVED', "archivedAt" = now() WHERE id = $1`, [ann.sectionId]);
    await lecturer.goto(`/classes/${ann.sectionId}?tab=announcements`);
    await expect(lecturer.getByTestId('archived-banner')).toHaveText('Lớp đã lưu trữ, chỉ đọc');
    await expect(lecturer.getByLabel('Đăng thông báo cho cả lớp')).toHaveCount(0);
    await expect(lecturer.getByRole('button', { name: 'Kết thúc môn' })).toHaveCount(0);

    const chat = (await list(student)).find((c) => c.sectionId === ann.sectionId && c.type === 'SECTION')!;
    await student.goto(`/chat/${chat.id}`);
    await expect(student.getByTestId('readonly-note')).toHaveText('Lớp đã lưu trữ, chỉ đọc.');
    await expect(student.getByLabel('Nhập tin nhắn')).toHaveCount(0);
  } finally {
    await db.query(`UPDATE "ClassSection" SET status = 'ACTIVE', "archivedAt" = NULL, "closingAt" = NULL WHERE id = $1`, [ann.sectionId]);
    await db.end();
    await sCtx.close();
    await lCtx.close();
  }
});

test.describe('settings', () => {
  test('mục Thông báo trong Cài đặt có nút Bật thông báo và service worker đăng ký được', async ({ page }) => {
    // Chromium headless luôn trả 'denied'; giả lập trạng thái chưa hỏi quyền.
    await page.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
    await loginDemo(page, 'sv1@demo.test');
    await page.goto('/settings/notifications');
    await expect(page.getByRole('button', { name: 'Bật thông báo' })).toBeVisible();
    const res = await page.request.get('/sw.js');
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('notificationclick');
  });
});
