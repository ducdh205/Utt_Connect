import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { loginDemo } from './helpers';

const FIXTURE = join(__dirname, 'fixtures', 'roster.xlsx');

test.describe('nhập danh sách lớp', () => {
  test('admin tải roster.xlsx lên thì thấy 8 lớp, áp dụng xong giảng viên thấy lớp của mình', async ({ page }) => {
    await loginDemo(page, 'admin@demo.test');
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Nhập danh sách' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tải tệp mẫu' })).toHaveAttribute('href', '/mau-danh-sach.xlsx');

    await page.locator('input[type=file]').setInputFiles(FIXTURE);
    await expect(page.getByTestId('roster-summary')).toHaveText('Tệp có 8 lớp');
    await expect(page.getByRole('tab', { name: /^Thêm \(\d+\)$/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Rút \(\d+\)$/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Lỗi \(0\)$/ })).toBeVisible();

    await page.getByRole('button', { name: 'Áp dụng' }).click();
    await expect(page.getByRole('status')).toHaveText('Đã áp dụng danh sách cho 8 lớp.');

    // gv1 dạy 2 trong 8 lớp.
    await page.context().clearCookies();
    await loginDemo(page, 'gv1@demo.test');
    await page.goto('/classes');
    await expect(page.getByTestId('section-card')).toHaveCount(2);
    await expect(page.getByRole('heading', { name: 'Nhập danh sách' })).toBeVisible();
  });

  test('sinh viên thấy các lớp mình học trên /classes, không có thẻ nhập danh sách', async ({ page }) => {
    await loginDemo(page, 'sv1@demo.test');
    await page.goto('/classes');
    await expect(page.getByTestId('section-card').first()).toBeVisible();
    await expect(page.getByTestId('section-card').first()).toContainText('INT1340');
    await expect(page.getByRole('heading', { name: 'Nhập danh sách' })).toHaveCount(0);
  });

  test('tệp chỉ có tiêu đề, hoặc không thêm rút ai, thì nói rõ', async ({ page }) => {
    await loginDemo(page, 'admin@demo.test');
    await page.goto('/admin');
    await page.locator('input[type=file]').setInputFiles(join(__dirname, 'fixtures', 'roster-chi-tieu-de.xlsx'));
    await expect(page.locator('p[role=alert]')).toHaveText('Tệp chưa có sinh viên nào.');
    await expect(page.getByTestId('roster-summary')).toHaveCount(0);
    await page.locator('input[type=file]').setInputFiles(FIXTURE);
    await expect(page.getByTestId('roster-summary')).toHaveText('Tệp có 8 lớp');
    await expect(page.getByText('Không có sinh viên nào được thêm hay rút.')).toBeVisible();
    await expect(page.locator('p[role=alert]')).toHaveCount(0);
    // Vẫn áp dụng được: máy chủ còn điền mã SV cho tài khoản chưa có mã.
    await expect(page.getByRole('button', { name: 'Áp dụng' })).toBeEnabled();
  });

  test('tệp không phải Excel bị báo lỗi tiếng Việt', async ({ page }) => {
    await loginDemo(page, 'admin@demo.test');
    await page.goto('/admin');
    await page.locator('input[type=file]').setInputFiles({ name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('không phải excel') });
    await expect(page.locator('p[role=alert]')).toHaveText('Tệp phải là Excel định dạng .xlsx.');
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
  });

  test('đang tải danh sách lên thì đứt mạng: bấm "Thử lại" gửi lại đúng tệp đó, không phải chọn lại', async ({ page }) => {
    await loginDemo(page, 'admin@demo.test');
    await page.goto('/admin');
    await page.route('**/api/rosters/preview', (r) => r.abort());
    await page.locator('input[type=file]').setInputFiles(FIXTURE);
    await expect(page.getByRole('alert').filter({ hasText: 'Không tải được tệp lên.' })).toBeVisible();
    await page.unroute('**/api/rosters/preview');
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect(page.getByTestId('roster-summary')).toHaveText('Tệp có 8 lớp');
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
  });
});
