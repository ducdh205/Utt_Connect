import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

test('giảng viên mở lớp, gán rồi bỏ lớp trưởng cho một sinh viên', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}`);
  await expect(page.getByRole('heading', { name: 'Thành viên' })).toBeVisible();
  const row = page.getByTestId('member-row').first();
  await expect(row).toBeVisible();
  await expect(row.getByText('Lớp trưởng', { exact: true })).toHaveCount(0);

  await row.getByRole('button', { name: 'Gán lớp trưởng' }).click();
  await expect(row.getByText('Lớp trưởng', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Bỏ lớp trưởng' })).toBeVisible();

  await row.getByRole('button', { name: 'Bỏ lớp trưởng' }).click();
  await expect(row.getByText('Lớp trưởng', { exact: true })).toHaveCount(0);
});

test('sinh viên mở lớp thấy thành viên nhưng không có nút gán', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}`);
  await expect(page.getByTestId('member-row').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /lớp trưởng/i })).toHaveCount(0);
});
