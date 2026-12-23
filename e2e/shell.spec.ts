import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

const LABELS = ['Bảng tin', 'Tin nhắn', 'Lớp học', 'Lịch', 'Chợ', 'Menu'];

test.describe('khung giao diện', () => {
  test.beforeEach(async ({ page }) => {
    await loginDemo(page);
  });

  test('375px: thấy thanh dưới 6 mục, không thấy cột trái, TopBar nền brand', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    const bottom = page.getByTestId('bottom-nav');
    await expect(bottom).toBeVisible();
    await expect(bottom.getByRole('link')).toHaveCount(6);
    for (const label of LABELS) await expect(bottom.getByRole('link', { name: label })).toBeVisible();
    await expect(page.getByTestId('side-nav')).toBeHidden();
    const bg = await page.getByTestId('topbar').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(38, 34, 98)');
    const fg = await page.getByTestId('topbar').evaluate((el) => getComputedStyle(el).color);
    expect(fg).toBe('rgb(255, 255, 255)');
    const topbarHeight = await page.getByTestId('topbar').evaluate((el) => el.getBoundingClientRect().height);
    expect(topbarHeight).toBe(56);
    const active = bottom.getByRole('link', { name: 'Bảng tin' });
    await expect(active).toHaveAttribute('aria-current', 'page');
    expect(await active.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(38, 34, 98)');
    expect(await active.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(247, 148, 33)');
  });

  test('375px: Menu có hồ sơ của mình, lối tắt và Đăng xuất', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
    await expect(page.getByRole('heading', { name: 'Menu' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Xem trang cá nhân của bạn/ })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Cộng đồng' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  });

  test('1440px: thanh trên có tab giữa, cột trái và cột phải, không thấy thanh dưới, bảng tin tối đa 680px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const top = page.getByTestId('topbar');
    const tabs = top.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(tabs.getByRole('link')).toHaveCount(6);
    await expect(tabs.getByRole('link', { name: 'Bảng tin' })).toHaveAttribute('aria-current', 'page');
    await expect(top.getByRole('searchbox', { name: 'Tìm trên UTT Connect' })).toBeVisible();
    await expect(page.getByTestId('side-nav')).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Bên lề' })).toBeVisible();
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
    const width = await page.locator('main').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(680);
  });

  test('ô tìm kiếm trên thanh trên không đè lên nút Bảng tin', async ({ page }) => {
    for (const [width, expected] of [[1024, 0], [1100, 0], [1280, 240]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const search = (await page.getByTestId('topbar').getByRole('search').boundingBox())!;
      const nav = (await page.getByRole('navigation', { name: 'Điều hướng chính' }).boundingBox())!;
      expect(search.x + search.width, `${width}px`).toBeLessThanOrEqual(nav.x);
      expect(search.width).toBeGreaterThanOrEqual(expected || 180);
    }
  });

  test('1280px: menu tài khoản có trang cá nhân và Đăng xuất; tìm kiếm dẫn tới trang Tìm kiếm', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Tài khoản của bạn' }).click();
    await expect(page.getByRole('link', { name: /Xem trang cá nhân của bạn/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeHidden();
    const search = page.getByRole('searchbox', { name: 'Tìm trên UTT Connect' });
    await search.fill('Sinh');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=Sinh$/);
    await expect(page.getByRole('searchbox', { name: /Tìm người, bài viết/ })).toHaveValue('Sinh');
    // Dữ liệu demo không có ai tên "Sinh" nhưng có bài viết chứa chữ này (tìm không phân biệt dấu).
    await expect(page.getByTestId('search-posts').getByRole('article').first()).toBeVisible();
  });
});
