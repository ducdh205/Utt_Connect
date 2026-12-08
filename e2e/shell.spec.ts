import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

const LABELS = ['Bảng tin', 'Tin nhắn', 'Lớp học', 'Lịch', 'Chợ', 'Cá nhân'];

test.describe('khung giao diện', () => {
  test.beforeEach(async ({ page }) => {
    await loginDemo(page);
  });

  test('375px: thấy thanh dưới 6 mục, không thấy SideNav, TopBar nền brand', async ({ page }) => {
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

  test('1280px: thấy SideNav, không thấy thanh dưới, nội dung tối đa 680px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const side = page.getByTestId('side-nav');
    await expect(side).toBeVisible();
    // 6 mục điều hướng + Cộng đồng (Việc 12) + Thông báo (Việc 5)
    await expect(side.getByRole('link')).toHaveCount(8);
    await expect(page.getByTestId('bottom-nav')).toBeHidden();
    const width = await page.locator('main').evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(680);
  });
});
