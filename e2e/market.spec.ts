import { expect, test } from '@playwright/test';
import { expectFocusKept, loginDemo } from './helpers';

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
  // Câu riêng cho mỗi lần chạy: tin của lần chạy trước vẫn còn trong cuộc trò chuyện.
  const hello = `Mình muốn mua ${title}`;
  await buyer.getByLabel('Nhập tin nhắn').fill(hello);
  await buyer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(buyer.getByTestId('message').filter({ hasText: hello })).toHaveCount(1, { timeout: 10_000 });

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

test('"Nhắn người bán": có tin đang gõ dở thì giữ nguyên; câu chào điền sẵn chưa sửa thì đổi theo món mới; đã bán thì không còn nút', async ({ page }) => {
  await loginDemo(page, 'sv2@demo.test');
  const sell = async (title: string, price: number) =>
    ((await (await page.request.post('/api/market/listings', { data: { title, price, category: 'Khác', description: '' } })).json()) as { id: string }).id;
  const [a, b] = [await sell(`Món A ${Date.now()}`, 1000), await sell(`Món B ${Date.now()}`, 0)];
  await loginDemo(page, 'sv1@demo.test');
  const box = page.getByLabel('Nhập tin nhắn');
  // Đi bằng liên kết trong trang: tải lại trang thì mất tin nháp.
  const contact = async (title: string) => {
    if (!page.url().includes('/market')) {
      await page.goBack();
      await page.getByRole('link', { name: 'Về Chợ' }).click();
    }
    await page.getByTestId('listings').getByTestId('listing').filter({ hasText: title }).first().click();
    await page.getByRole('button', { name: 'Nhắn người bán' }).click();
    await expect(page).toHaveURL(/\/chat\//);
  };
  await page.goto('/market');
  await contact('Món A');
  await expect(box).toHaveValue(/Món A.*1\.000/);
  await contact('Món B');
  await expect(box).toHaveValue(/Món B.*Cho tặng miễn phí/);
  await box.fill('Mình đang gõ dở');
  await contact('Món A');
  await expect(box).toHaveValue('Mình đang gõ dở');

  await loginDemo(page, 'sv2@demo.test');
  expect((await page.request.post(`/api/market/listings/${a}/sold`, { data: {} })).ok()).toBeTruthy();
  await loginDemo(page, 'sv1@demo.test');
  await page.goto(`/market/${a}`);
  await expect(page.getByTestId('sold-badge')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhắn người bán' })).toHaveCount(0);
  await page.goto(`/market/${b}`);
  await expect(page.getByRole('button', { name: 'Nhắn người bán' })).toBeVisible();
});

test('tin giá 0 ghi "Cho tặng miễn phí"; tên món một chữ dài không tràn khi chữ phóng to 200%', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const title = `Giaotrinhnhapmoncongnghephanmem${Date.now()}`;
  const res = await page.request.post('/api/market/listings', { data: { title, price: 0, category: 'Khác', description: '' } });
  const { id } = (await res.json()) as { id: string };
  await page.goto('/market');
  await expect(page.getByTestId('listings').getByTestId('listing').filter({ hasText: title })).toContainText('Cho tặng miễn phí');
  await page.goto(`/market/${id}`);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(page.getByTestId('price')).toHaveText('Cho tặng miễn phí');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('đánh dấu đã bán, mở bán lại: tiêu điểm không rơi về đầu trang', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const res = await page.request.post('/api/market/listings', { data: { title: `Tiêu điểm ${Date.now()}`, price: 1000, category: 'Khác', description: '' } });
  await page.goto(`/market/${((await res.json()) as { id: string }).id}`);
  await page.getByRole('button', { name: 'Đánh dấu đã bán' }).press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Xác nhận' }).press('Enter');
  await expect(page.getByTestId('sold-badge')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'đánh dấu đã bán');
  await page.getByRole('button', { name: 'Mở bán lại' }).press('Enter');
  await expect(page.getByTestId('sold-badge')).toHaveCount(0);
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'mở bán lại');
});
