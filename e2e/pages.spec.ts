import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

test('trang chính thức: sự kiện hiển thị giờ Việt Nam, tham gia và bỏ tham gia, bài của trang ở bảng tin', async ({ page, browser, baseURL }) => {
  // Quản trị tạo trang, gán quản trị trang, đăng bài và tạo sự kiện qua API.
  const adminCtx = await browser.newContext({ baseURL });
  const admin = await adminCtx.newPage();
  await loginDemo(admin, 'admin@demo.test');
  const name = `Đoàn trường ${Date.now()}`;
  const created = await admin.request.post('/api/pages', { data: { name, kind: 'CLUB' } });
  expect(created.status()).toBe(201);
  const pg = (await created.json()) as { id: string };
  const me = (await (await admin.request.get('/api/me')).json()) as { id: string };
  expect((await admin.request.post(`/api/pages/${pg.id}/admins`, { data: { userId: me.id } })).ok()).toBeTruthy();
  const body = `Thông báo trang ${Date.now()}`;
  expect((await admin.request.post(`/api/pages/${pg.id}/posts`, { data: { topic: 'EVENT', body } })).status()).toBe(201);
  // 20/12/2026 01:00 UTC = 08:00 giờ Việt Nam
  const ev = await admin.request.post(`/api/pages/${pg.id}/events`, { data: { title: 'Ngày hội việc làm', place: 'Hội trường A', startsAt: '2026-12-20T01:00:00.000Z' } });
  expect(ev.status()).toBe(201);
  await adminCtx.close();

  await loginDemo(page, 'sv1@demo.test');
  await page.goto(`/pages/${pg.id}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByTestId('event-time')).toHaveText('08:00 20/12/2026');
  await expect(page.getByTestId('attendee-count')).toHaveText('0');
  await page.getByRole('button', { name: 'Tham gia', exact: true }).click();
  await expect(page.getByTestId('attendee-count')).toHaveText('1');
  await page.reload();
  await expect(page.getByTestId('attendee-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Bỏ tham gia' }).click();
  await expect(page.getByTestId('attendee-count')).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Đăng bài cho trang' })).toHaveCount(0);

  // Bài của trang ở bảng tin chính, gắn tên trang
  await page.goto('/');
  const post = page.getByTestId('post').filter({ hasText: body });
  await expect(post.getByTestId('post-page')).toHaveText(name);
});
