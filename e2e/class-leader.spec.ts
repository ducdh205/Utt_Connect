import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

async function openFirstSection(page: Page) {
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}?tab=members`);
  await expect(page.getByRole('heading', { name: 'Thành viên' })).toBeVisible();
  await expect(page.getByTestId('member-row').first()).toBeVisible();
}

test('giảng viên tìm không dấu, mở sheet, gán lớp trưởng thì người đó lên đầu', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  await openFirstSection(page);
  const total = await page.getByTestId('member-row').count();
  // Lấy một người cuối danh sách, tìm bằng một phần tên không dấu.
  const lastName = (await page.getByTestId('member-row').last().locator('span').first().innerText()).trim();
  const folded = lastName.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  await page.getByLabel('Tìm thành viên').fill(folded);
  await expect(page.getByTestId('member-count')).toContainText(`/ ${total} kết quả`);
  const row = page.getByTestId('member-row').first();
  await expect(row).toContainText(lastName);

  await row.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Gán lớp trưởng' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('member-row').first().getByText('Lớp trưởng', { exact: true })).toBeVisible();

  await page.getByLabel('Tìm thành viên').fill('');
  await expect(page.getByTestId('member-count')).toHaveText(`${total} thành viên`);
  const first = page.getByTestId('member-row').first();
  await expect(first).toContainText(lastName);
  await expect(first.getByText('Lớp trưởng', { exact: true })).toBeVisible();

  // Bỏ lại để không ảnh hưởng lần chạy sau.
  await first.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Bỏ lớp trưởng' }).click();
  await expect(page.getByText('Lớp trưởng', { exact: true })).toHaveCount(0);
});

test('sinh viên mở lớp: bấm dòng không mở sheet, không có nút gán', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await openFirstSection(page);
  await page.getByTestId('member-row').first().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /lớp trưởng/i })).toHaveCount(0);
});

test('375px: mỗi dòng thành viên không cao quá 64px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await loginDemo(page, 'gv1@demo.test');
  await openFirstSection(page);
  for (let i = 0; i < 5; i++) {
    const box = await page.getByTestId('member-row').nth(i).boundingBox();
    expect(box!.height).toBeLessThanOrEqual(64);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test('sheet: Escape đóng và trả focus về dòng đã bấm', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  await openFirstSection(page);
  const row = page.getByTestId('member-row').nth(2).getByRole('button');
  await row.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /lớp trưởng/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(row).toBeFocused();
});
