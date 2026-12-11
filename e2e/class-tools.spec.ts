import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

test('giảng viên tạo hạn nộp, /calendar hiện theo tuần và ngày', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  const title = `Hạn thử e2e ${Date.now()}`;
  const dueAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const res = await page.request.post(`/api/sections/${items[0].id}/deadlines`, { data: { title, kind: 'SUBMISSION', dueAt } });
  expect(res.status()).toBe(201);

  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: 'Lịch hạn nộp' })).toBeVisible();
  await expect(page.getByTestId('calendar-week').first()).toBeVisible();
  const item = page.getByTestId('deadline-item').filter({ hasText: title });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Nộp bài');
  const link = item.getByRole('link');
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await link.click();
  await expect(page).toHaveURL(/tab=deadlines/);
  await expect(page.getByTestId('deadline-item').filter({ hasText: title })).toBeVisible();
});

test('thẻ bình chọn trong chat: tạo, bỏ phiếu, đổi phiếu', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const convs = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
  const section = convs.items.find((c) => c.type === 'SECTION')!;
  await page.goto(`/chat/${section.id}`);
  await page.getByRole('button', { name: 'Tạo bình chọn' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bình chọn' });
  await dialog.getByLabel('Câu hỏi').fill('Học bù vào buổi nào?');
  await dialog.getByLabel('Lựa chọn 1').fill('Thứ Bảy');
  await dialog.getByLabel('Lựa chọn 2').fill('Chủ nhật');
  await dialog.getByRole('button', { name: 'Đăng bình chọn' }).click();
  await expect(dialog).toHaveCount(0);

  const card = page.getByTestId('poll-card').last();
  await expect(card).toContainText('Học bù vào buổi nào?');
  await card.getByRole('button', { name: /Thứ Bảy/ }).click();
  await expect(card.getByRole('button', { name: /Thứ Bảy/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('1 phiếu');
  await card.getByRole('button', { name: /Chủ nhật/ }).click();
  await expect(card.getByRole('button', { name: /Chủ nhật/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('1 phiếu');
  const box = await card.getByRole('button', { name: /Chủ nhật/ }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});
