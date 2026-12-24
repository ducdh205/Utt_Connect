import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

// Review Focus 2: tệp lớn phải qua được proxy Caddy (:8080), và quá 50 MB thì nhận 422 có message tiếng Việt.
const MB = 1024 * 1024;

test.describe('tải tệp qua proxy :8080', () => {
  test.setTimeout(180_000);

  test('40 MB → 201 và tải lại đúng kích thước', async ({ page }) => {
    await loginDemo(page);
    const res = await page.request.post('/api/uploads', {
      multipart: { file: { name: 'tep-40mb.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(40 * MB, 7) } },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ name: 'tep-40mb.bin', mime: 'application/octet-stream', size: 40 * MB });

    // Người tải (tệp chưa gắn vào tin) tải lại được qua API, không qua URL MinIO.
    const link = await page.request.get(`/api/attachments/${body.id}/url`);
    expect(await link.json()).toEqual({ url: `/api/attachments/${body.id}/content` });
    const content = await page.request.get(`/api/attachments/${body.id}/content`);
    expect(content.status()).toBe(200);
    expect((await content.body()).length).toBe(40 * MB);
  });

  test('51 MB → 422 FILE_TOO_LARGE, message tiếng Việt', async ({ page }) => {
    await loginDemo(page);
    const res = await page.request.post('/api/uploads', {
      multipart: { file: { name: 'tep-51mb.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(51 * MB, 7) } },
    });
    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ code: 'FILE_TOO_LARGE', message: 'Tệp vượt quá 50 MB' });
  });
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const image = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG });
const pdf = { name: 'de.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') };
const stop = (page: Page) => page.getByRole('button', { name: 'Ngừng tải' });
/** Máy chủ nhận yêu cầu rồi im lặng mãi. */
const silent = (page: Page, url: string) => page.route(url, () => {});
const cancelled = (page: Page, url: string) => page.waitForEvent('requestfailed', (r) => r.url().includes(url));

async function openPost(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await dialog.getByLabel('Nội dung').fill('Chữ đã gõ');
  return dialog;
}

async function openDocument(page: Page) {
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}?tab=documents`);
  await page.getByTestId('open-upload').click();
  const dialog = page.getByRole('dialog', { name: 'Tải tài liệu lên' });
  await dialog.getByLabel(/^Tệp/).setInputFiles(pdf);
  await dialog.getByLabel('Tiêu đề').fill('Đề thử');
  return dialog;
}

test('máy chủ im lặng khi tải ảnh: ngừng được rồi chọn lại, đóng hộp thì lượt tải bị hủy', async ({ page }) => {
  await loginDemo(page);
  const dialog = await openPost(page);
  await silent(page, '**/api/uploads');
  await page.getByTestId('post-images').setInputFiles(image('mot.png'));
  const first = cancelled(page, '/api/uploads');
  expect(Math.round((await stop(page).boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  await stop(page).click();
  await first;
  await expect(stop(page)).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Chữ đã gõ');

  await page.getByTestId('post-images').setInputFiles(image('hai.png'));
  await expect(stop(page)).toBeVisible();
  const second = cancelled(page, '/api/uploads');
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await second;
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
  await expect(dialog.getByRole('img')).toHaveCount(0);
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('');
});

test('bấm "Ngừng tải" bằng bàn phím: tiêu điểm về nút đã bắt đầu lượt tải', async ({ page }) => {
  await loginDemo(page);
  await silent(page, '**/api/uploads');
  await openPost(page);
  const pick = page.getByRole('button', { name: 'Thêm ảnh' });
  const chooser = page.waitForEvent('filechooser');
  await pick.press('Enter');
  await (await chooser).setFiles(image('mot.png'));
  await stop(page).focus();
  await page.keyboard.press('Enter');
  await expect(stop(page)).toHaveCount(0);
  await expect(pick).toBeFocused();

  await silent(page, '**/api/documents');
  const dialog = await openDocument(page);
  const send = dialog.getByRole('button', { name: 'Tải lên' });
  await send.press('Enter');
  await stop(page).focus();
  await page.keyboard.press('Enter');
  await expect(stop(page)).toHaveCount(0);
  await expect(send).toBeFocused();
});

test('60 giây không có tiến triển thì báo lỗi, chữ còn nguyên và chọn lại được', async ({ page }) => {
  await page.clock.install();
  await loginDemo(page);
  const dialog = await openPost(page);
  await silent(page, '**/api/uploads');
  await page.getByTestId('post-images').setInputFiles(image('mot.png'));
  await expect(stop(page)).toBeVisible();
  await page.clock.fastForward(50_000);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.clock.fastForward(11_000);
  await expect(dialog.getByRole('alert')).toContainText('Máy chủ không phản hồi');
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Chữ đã gõ');
  await page.unrouteAll();
  await page.getByTestId('post-images').setInputFiles(image('hai.png'));
  await expect(dialog.getByRole('img', { name: 'hai.png' })).toBeVisible();
});

test('chat: chọn tệp khi trang chưa tải xong thông tin của mình thì tệp vẫn được tải, không mất lặng lẽ', async ({ page }) => {
  await loginDemo(page);
  await silent(page, '**/api/uploads');
  await page.route('**/api/me', async (r) => {
    await new Promise((ok) => setTimeout(ok, 2000));
    await r.continue();
  });
  const { items } = (await (await page.request.get('/api/conversations')).json()) as { items: { id: string; type: string }[] };
  await page.goto(`/chat/${items.find((c) => c.type === 'SECTION')!.id}`);
  await page.getByTestId('file-input').setInputFiles(image('som.png'));
  await expect(stop(page)).toBeVisible();
});

test('rời trang khi đang tải tệp ở chat và ảnh đại diện thì lượt tải bị hủy', async ({ page }) => {
  await loginDemo(page);
  await silent(page, '**/api/uploads');
  const { items } = (await (await page.request.get('/api/conversations')).json()) as { items: { id: string; type: string }[] };
  await page.goto(`/chat/${items.find((c) => c.type === 'SECTION')!.id}`);
  await page.getByTestId('file-input').setInputFiles(image('chat.png'));
  await expect(stop(page)).toBeVisible();
  let gone = cancelled(page, '/api/uploads');
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await gone;

  const me = (await (await page.request.get('/api/me')).json()) as { id: string };
  await page.goto(`/u/${me.id}`);
  await page.getByTestId('avatar-input').setInputFiles(image('mat.png'));
  gone = cancelled(page, '/api/uploads');
  await stop(page).click();
  await gone;
  await expect(page.getByRole('button', { name: 'Đổi ảnh đại diện' })).toBeEnabled();
  await page.getByTestId('avatar-input').setInputFiles(image('mat.png'));
  await expect(stop(page)).toBeVisible();
  gone = cancelled(page, '/api/uploads');
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Chợ' }).click();
  await gone;
  await expect(page.locator('#announcer')).not.toHaveText('Đang tải ảnh lên…');
});

test('tài liệu: ngừng tải thì danh sách được làm mới và không nói chắc là đã hủy; Esc cũng đóng được', async ({ page }) => {
  await loginDemo(page);
  const dialog = await openDocument(page);
  await silent(page, '**/api/documents');
  const submit = dialog.getByRole('button', { name: 'Tải lên' });
  const list = () => page.waitForRequest((r) => r.method() === 'GET' && r.url().includes('/documents?sectionId='));
  await submit.click();
  let refreshed = list();
  await stop(page).click();
  await refreshed;
  await expect(dialog).toContainText('Nếu tệp đã gửi xong thì tài liệu vẫn được lưu');

  await submit.click();
  await expect(stop(page)).toBeVisible();
  const gone = cancelled(page, '/api/documents');
  refreshed = list();
  await page.keyboard.press('Escape');
  await gone;
  await refreshed;
  await expect(dialog).toBeHidden();
});

test('danh sách lớp: ngừng tải rồi chọn lại được', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  await page.goto('/admin');
  const input = page.locator('input[accept=".xlsx"]');
  await silent(page, '**/api/rosters/preview');
  await input.setInputFiles('e2e/fixtures/roster.xlsx');
  await expect(input).toBeDisabled();
  await stop(page).click();
  await expect(input).toBeEnabled();
  await page.unrouteAll();
  await input.setInputFiles('e2e/fixtures/roster.xlsx');
  await expect(page.getByTestId('roster-summary')).toBeVisible();
});

test('tệp bị proxy chặn vì quá lớn: nói là tệp quá lớn chứ không báo lỗi chung', async ({ page }, info) => {
  const big = info.outputPath('to.png');
  writeFileSync(big, Buffer.alloc(61 * MB, 7));
  await loginDemo(page);
  const dialog = await openPost(page);
  await page.getByTestId('post-images').setInputFiles(big);
  await expect(dialog.getByRole('alert')).toHaveText('Tệp quá lớn, hãy chọn tệp nhỏ hơn 50 MB.', { timeout: 30_000 });
});

test('Chợ: một ảnh trong lượt hỏng thì giữ ảnh đã lên, nói rõ ảnh nào chưa; tệp không phải ảnh thì báo ngay', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/market');
  await page.getByRole('main').getByRole('button', { name: /Đăng/ }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Đăng tin bán' });
  let sent = 0;
  await page.route('**/api/uploads', (r) => (++sent === 2 ? r.abort() : r.continue()));
  const input = page.getByTestId('listing-photos');
  await input.setInputFiles([image('mot.png'), image('hai.png'), image('ba.png')]);
  await expect(dialog.getByRole('alert')).toContainText('Chưa tải được hai.png và 1 tệp sau đó.');
  await expect(dialog.getByRole('img')).toHaveCount(1);

  await input.setInputFiles(pdf);
  await expect(dialog.getByRole('alert')).toHaveText('Chỉ nhận ảnh PNG hoặc JPEG.');
  expect(sent).toBe(2);
});
