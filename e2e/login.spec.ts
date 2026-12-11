import { expect, test, type Page } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({ path: resolve(__dirname, '../.env'), quiet: true });
const PASSCODE = process.env.DEMO_PASSCODE ?? 'demo-passcode';

  test('?next= dạng /<tab>/evil.com không chuyển ra trang ngoài sau khi đăng nhập', async ({ page }) => {
    await page.goto('/login?next=' + encodeURIComponent('/\t/evil.com'));
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(new URL(page.url()).hostname).not.toBe('evil.com');
  });

async function submitLogin(page: Page, email: string, passcode: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mã truy cập').fill(passcode);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

test.describe('đăng nhập', () => {
  test('chưa đăng nhập vào / thì bị đưa về /login, có ô email, mã truy cập và dòng cảnh báo', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Mã truy cập')).toBeVisible();
    await expect(page.getByText('Bản dùng thử: dữ liệu sẽ bị xóa, đừng nhập thông tin cá nhân thật.')).toBeVisible();
    const button = page.getByRole('button', { name: 'Đăng nhập' });
    expect(await button.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(247, 148, 33)');
    expect(await button.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(38, 34, 98)');
  });

  test('sv1 đăng nhập bằng mã truy cập rồi vào /', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Bảng tin' })).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 'sid')).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  });

  test('sai mã thì thấy thông báo lỗi tiếng Việt và vẫn ở /login', async ({ page }) => {
    await submitLogin(page, 'sv2@demo.test', 'ma-sai');
    await expect(page.locator('p[role=alert]')).toHaveText('Email hoặc mã truy cập không đúng.');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('trang cá nhân: đổi cài đặt, xem hồ sơ, đăng xuất', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/settings');
    await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('CLASSMATES');
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu cài đặt.');
    await page.reload();
    await expect(page.getByLabel('Ai được nhắn tin cho bạn')).toHaveValue('CLASSMATES');
    await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('EVERYONE');
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu cài đặt.');

    const me = (await (await page.request.get('/api/me')).json()) as { id: string };
    await page.goto(`/u/${me.id}`);
    await expect(page.getByText('Sinh viên', { exact: true })).toBeVisible();

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.request.get('/api/me')).status()).toBe(401);
  });

  test('phiên đã mất (cookie sid cũ, ví dụ sau demo:reset) → tự về /login?next=..., đăng nhập lại thì quay về đúng trang', async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: 'sid', value: 'phien-da-mat', url: baseURL ?? 'http://localhost:8080' }]);
    await page.goto('/people');
    await expect(page).toHaveURL(/\/login\?next=%2Fpeople$/);
    await expect.poll(async () => (await page.context().cookies()).find((c) => c.name === 'sid')).toBeUndefined();
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/people$/);
  });
});
