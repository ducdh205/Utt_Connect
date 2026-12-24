import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

test('đăng tin trong dialog, xem chi tiết với giá VND, người mua nhắn người bán và đánh giá sau khi bán', async ({ page, browser, baseURL }) => {
  await loginDemo(page, 'sv1@demo.test');
  const title = `Giáo trình e2e ${Date.now()}`;
  await page.goto('/market');
  await page.getByRole('button', { name: 'Đăng tin bán' }).click();
  const dlg = page.getByRole('dialog', { name: 'Đăng tin bán' });
  await dlg.getByLabel('Tiêu đề').fill(title);
  await dlg.getByLabel('Giá (đồng)').fill('-5');
  await dlg.getByRole('button', { name: 'Đăng tin', exact: true }).click();
  await expect(dlg.getByRole('alert')).toContainText('Chưa hiểu giá bạn nhập');
  await dlg.getByLabel('Giá (đồng)').fill('50000');
  await dlg.getByTestId('listing-photos').setInputFiles({ name: 'anh.png', mimeType: 'image/png', buffer: PNG });
  await expect(dlg.getByRole('img', { name: 'anh.png' })).toBeVisible();
  await dlg.getByRole('button', { name: 'Đăng tin', exact: true }).click();
  const card = page.getByTestId('listing').filter({ hasText: title });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(/\/market\/[0-9a-f-]{36}$/);
  const url = page.url();
  const price = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(50000);
  await expect(page.getByTestId('price')).toHaveText(price);
  await expect(page.getByRole('button', { name: 'Nhắn người bán' })).toHaveCount(0);

  // Người mua nhắn người bán
  const buyerCtx = await browser.newContext({ baseURL, viewport: { width: 375, height: 800 } });
  const buyer = await buyerCtx.newPage();
  await loginDemo(buyer, 'sv2@demo.test');
  await buyer.goto(url);
  await buyer.getByRole('button', { name: 'Nhắn người bán' }).click();
  await expect(buyer).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await buyer.getByLabel('Nhập tin nhắn').fill('Mình muốn mua món này');
  await buyer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(buyer.getByTestId('message').filter({ hasText: 'Mình muốn mua món này' })).toHaveCount(1, { timeout: 10_000 });

  // Người bán ghi người mua và đánh dấu đã bán
  await page.getByRole('button', { name: 'Đánh dấu đã bán' }).click();
  const sell = page.getByRole('dialog', { name: 'Đánh dấu đã bán' });
  // Danh sách chỉ gồm người đã nhắn người bán (tên thật trong seed), chọn đúng người mua vừa nhắn.
  const buyerName = ((await (await buyer.request.get('/api/me')).json()) as { name: string }).name;
  await expect(sell.getByRole('option', { name: buyerName, exact: true })).toBeAttached();
  await sell.getByLabel(/Người mua/).selectOption({ label: buyerName });
  await sell.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(page.getByTestId('sold-badge')).toBeVisible();

  // Người mua đánh giá 5 sao
  await buyer.goto(url);
  await buyer.getByRole('button', { name: '5 sao' }).click();
  await expect(buyer.getByTestId('my-review')).toContainText('5 sao');
  await buyerCtx.close();
});

test('Chợ lọc không ra món nào: nói là không khớp bộ lọc, bấm "Bỏ lọc" thì thấy lại tin', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await page.request.post('/api/market/listings', { data: { title: `Món thử lọc ${Date.now()}`, price: 1000, category: 'Khác', description: '' } });
  await page.route(/\/api\/market\/listings\?.*category=/, (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.goto('/market');
  await expect(page.getByTestId('listing').first()).toBeVisible();
  await page.getByLabel('Loại hàng').first().selectOption({ index: 1 });
  await expect(page.getByText('Không có món nào khớp bộ lọc')).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await expect(page.getByLabel('Loại hàng').first()).toHaveValue('');
  await expect(page.getByTestId('listings').getByTestId('listing').first()).toBeVisible();
});

test('người bán sửa, đánh dấu đã bán, mở bán lại rồi xóa tin', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const title = `Tin để sửa ${Date.now()}`;
  const { id } = (await (
    await page.request.post('/api/market/listings', { data: { title, price: 1000, category: 'Khác', description: '' } })
  ).json()) as { id: string };
  await page.goto('/market');
  await page.getByTestId('listings').getByText(title).click();
  await expect(page).toHaveURL(new RegExp(`/market/${id}$`));
  const menu = () => page.getByRole('button', { name: 'Tùy chọn cho tin bán' });
  await menu().click();
  await page.getByRole('menuitem', { name: 'Sửa tin' }).click();
  const form = page.getByRole('dialog', { name: 'Sửa tin bán' });
  await form.getByLabel('Tiêu đề').fill(`${title} đã sửa`);
  await form.getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByRole('heading', { name: `${title} đã sửa` })).toBeVisible();
  await page.getByRole('button', { name: 'Đánh dấu đã bán' }).click();
  await page.getByRole('dialog', { name: 'Đánh dấu đã bán' }).getByRole('button', { name: 'Xác nhận' }).click();
  await expect(page.getByTestId('sold-badge')).toBeVisible();
  await page.getByRole('button', { name: 'Mở bán lại' }).click();
  await expect(page.getByTestId('sold-badge')).toHaveCount(0);
  await menu().click();
  await page.getByRole('menuitem', { name: 'Xóa tin' }).click();
  await page.getByRole('dialog', { name: 'Xóa tin bán?' }).getByRole('button', { name: 'Xóa tin' }).click();
  await expect(page).toHaveURL(/\/market$/);
  await expect(page.getByTestId('listing').first()).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
});
