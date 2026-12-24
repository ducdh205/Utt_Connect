import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

test('trang cá nhân của mình: đổi tiểu sử, ảnh đại diện, thấy bài của mình ở tab Bài viết', async ({ page }) => {
  await loginDemo(page, 'sv3@demo.test');
  const me = (await (await page.request.get('/api/me')).json()) as { id: string; name: string };
  const body = `bài-hồ-sơ-${Date.now()}`;
  expect((await page.request.post('/api/posts', { data: { topic: 'LIFE', body } })).ok()).toBeTruthy();

  await page.goto(`/u/${me.id}`);
  await expect(page.getByRole('heading', { level: 1, name: me.name })).toBeVisible();
  await expect(page.getByTestId('post').filter({ hasText: body })).toBeVisible();

  const bio = `Tiểu sử ${Date.now()}`;
  await page.getByRole('button', { name: 'Chỉnh sửa trang cá nhân' }).click();
  const dlg = page.getByRole('dialog', { name: 'Chỉnh sửa trang cá nhân' });
  await dlg.getByLabel('Tiểu sử').fill(bio);
  await dlg.getByRole('button', { name: 'Lưu' }).click();
  await expect(dlg).toBeHidden();
  await page.getByRole('tab', { name: 'Giới thiệu' }).click();
  await expect(page.getByRole('paragraph').filter({ hasText: bio })).toBeVisible();

  await page.getByTestId('avatar-input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await expect.poll(async () => ((await (await page.request.get('/api/me')).json()) as { avatarUrl: string | null }).avatarUrl).toMatch(/^\/api\/attachments\/.+\/content$/);
});

test('trang cá nhân người khác: nút Nhắn tin mở hội thoại riêng', async ({ page }) => {
  await loginDemo(page, 'sv2@demo.test');
  const sv2 = (await (await page.request.get('/api/me')).json()) as { id: string };
  await loginDemo(page, 'sv1@demo.test');
  await page.goto(`/u/${sv2.id}`);
  await page.getByRole('button', { name: 'Nhắn tin' }).click();
  await expect(page).toHaveURL(/\/chat\/[^/]+$/);
  await expect(page.getByLabel('Nhập tin nhắn')).toBeVisible();
});

test('đang sửa Cài đặt mà rời ứng dụng rồi quay lại: lựa chọn chưa lưu còn nguyên; bấm Lưu thì thấy đang lưu, hỏng thì báo', async ({ page }) => {
  await loginDemo(page, 'sv3@demo.test');
  await page.goto('/settings');
  const policy = page.getByLabel('Ai được nhắn tin cho bạn');
  await policy.selectOption('NOBODY');
  await page.getByLabel('Từ', { exact: true }).fill('22:30');
  await page.getByLabel('Đến', { exact: true }).fill('06:00');
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    window.dispatchEvent(new Event('online'));
  });
  await page.waitForLoadState('networkidle');
  await expect(policy).toHaveValue('NOBODY');
  await expect(page.getByLabel('Từ', { exact: true })).toHaveValue('22:30');

  await page.route('**/api/me/settings', async (r) => {
    await new Promise((ok) => setTimeout(ok, 800));
    await r.fulfill({ status: 500, json: { message: 'Máy chủ bận.' } });
  });
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  await expect(page.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Máy chủ bận.');
  await expect(policy).toHaveValue('NOBODY');
  await expect(page.getByRole('main').getByRole('alert')).toBeInViewport();
});

test('điện thoại: mở trang cá nhân thì trang không tràn ngang, kể cả lúc đang chuyển trang', async ({ page }) => {
  await loginDemo(page, 'sv3@demo.test');
  await page.goto('/menu');
  await page.evaluate(() => {
    const w = window as unknown as { over: number };
    w.over = 0;
    const look = () => {
      w.over = Math.max(w.over, document.documentElement.scrollWidth - 375);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('link', { name: /Xem trang cá nhân của bạn/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as unknown as { over: number }).over)).toBe(0);
});

test('Cài đặt: đổi thêm trong lúc đang lưu thì không báo đã lưu; giờ yên lặng thiếu một đầu thì nhắc, chưa gửi', async ({ page }) => {
  await loginDemo(page, 'sv33@demo.test');
  await page.goto('/settings');
  let sent = 0;
  await page.route('**/api/me/settings', async (r) => {
    sent++;
    await new Promise((ok) => setTimeout(ok, 800));
    await r.continue();
  });
  const save = page.getByRole('button', { name: 'Lưu cài đặt' });
  const saved = page.getByText('Đã lưu cài đặt.');
  await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('CLASSMATES');
  await save.click();
  await expect(page.getByRole('button', { name: 'Đang lưu…' })).toBeVisible();
  await page.getByLabel('Ai được xem hồ sơ của bạn').selectOption('NOBODY');
  await expect(save).toBeVisible();
  await expect(saved).toHaveCount(0);
  await save.click();
  await expect(saved).toBeVisible();
  expect(await (await page.request.get('/api/me')).json()).toMatchObject({ messagePolicy: 'CLASSMATES', profilePolicy: 'NOBODY' });

  const [from, to] = [page.getByLabel('Từ', { exact: true }), page.getByLabel('Đến', { exact: true })];
  const missing = page.getByRole('main').getByRole('alert').filter({ hasText: 'Hãy điền cả hai ô Từ và Đến' });
  await to.fill('');
  await from.fill('22:30');
  await save.click();
  await expect(missing).toBeVisible();
  await from.fill('');
  await to.fill('06:00');
  await save.click();
  await expect(missing).toBeVisible();
  expect(sent).toBe(2);
  await from.fill('22:30');
  await save.click();
  await expect(saved).toBeVisible();
  await expect(missing).toHaveCount(0);
});
