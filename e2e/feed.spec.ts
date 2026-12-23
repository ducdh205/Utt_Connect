import { expect, test, type Page } from '@playwright/test';
import { crc32, deflateSync } from 'node:zlib';
import { loginDemo } from './helpers';

test('bài chứa <script> hiện thành chữ, không chạy mã', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/');
  await page.getByRole('button', { name: /bạn đang nghĩ gì/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await sheet.getByLabel('Chủ đề').selectOption({ label: 'Hỏi đáp' });
  const text = `<script>alert(1)</script> ${Date.now()}`;
  await sheet.getByLabel('Nội dung').fill(text);
  await sheet.getByRole('button', { name: 'Đăng', exact: true }).click();
  const post = page.getByTestId('post').filter({ hasText: text }).first();
  await expect(post).toBeVisible();
  await expect(post).toContainText('<script>alert(1)</script>');
  await expect(post.locator('script')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(dialogs).toEqual([]);
});

test('cuộn vô hạn tải trang 2; thích và bình luận', async ({ page }) => {
  await loginDemo(page, 'sv2@demo.test');
  const tag = `cuon-${Date.now()}`;
  // Chắc chắn có hơn 20 bài để có trang 2.
  for (let i = 0; i < 22; i++) {
    const res = await page.request.post('/api/posts', { data: { topic: 'LIFE', body: `${tag} bài ${i}` } });
    expect(res.ok()).toBeTruthy();
  }
  await page.goto('/');
  const posts = page.getByTestId('post');
  await expect(posts.first()).toBeVisible();
  await expect.poll(() => posts.count()).toBeGreaterThanOrEqual(20);
  const before = await posts.count();
  await page.mouse.wheel(0, 100_000);
  await page.getByText('Bạn đã xem hết bài viết.').or(page.getByTestId('post').nth(before)).first().waitFor();
  await expect.poll(() => posts.count()).toBeGreaterThan(before);

  // Thích rồi bỏ thích
  const first = posts.first();
  const likes = first.getByTestId('like-count');
  const n = Number(await likes.textContent());
  await first.getByRole('button', { name: 'Thích', exact: true }).click();
  await expect(likes).toHaveText(String(n + 1));
  await first.getByRole('button', { name: 'Bỏ thích' }).click();
  await expect(likes).toHaveText(String(n));

  // Bình luận ngay dưới bài
  await first.getByRole('button', { name: 'Bình luận', exact: true }).click();
  await first.getByLabel('Viết bình luận').fill('Bình luận thử\ndòng hai');
  await first.getByRole('button', { name: 'Gửi bình luận' }).click();
  await expect(first.getByTestId('comment').last()).toContainText('Bình luận thử');
  await expect(first.getByTestId('comment-count')).not.toHaveText('0');
});

test('lọc theo chủ đề', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const body = `sukien-${Date.now()}`;
  await page.request.post('/api/posts', { data: { topic: 'EVENT', body } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sự kiện', exact: true }).click();
  await expect(page.getByTestId('post').filter({ hasText: body })).toBeVisible();
  await page.getByRole('button', { name: 'Học tập', exact: true }).click();
  await expect(page.getByTestId('post').filter({ hasText: body })).toHaveCount(0);
});

/** Mở bảng tin với đồng hồ giả để tua tới lần hỏi bài mới kế tiếp (60 giây). */
async function openFeed(page: Page) {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByTestId('post').first()).toBeVisible();
}

async function createPost(page: Page, body: string, extra: object = {}) {
  const res = await page.request.post('/api/posts', { data: { topic: 'LIFE', body, ...extra } });
  expect(res.ok()).toBeTruthy();
}

/** Bảo đảm bảng tin có hơn một trang. */
async function fillFeed(page: Page) {
  const feed = (await (await page.request.get('/api/feed?limit=50')).json()) as { items: unknown[] };
  for (let i = feed.items.length; i < 45; i++) await createPost(page, `dem ${Date.now()} ${i}`);
}

test('có bài mới: báo bằng nút, không tự chen vào; bấm thì lên đầu và thấy bài', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await fillFeed(page);
  await openFeed(page);
  const posts = page.getByTestId('post');
  const pill = page.getByTestId('new-posts');
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await expect(pill).toHaveCount(0);

  const text = `bai-moi-${Date.now()}`;
  await createPost(page, `${text} một`);
  await createPost(page, `${text} hai`);
  await page.clock.fastForward(61_000);
  await expect(pill).toHaveText('Có 2 bài viết mới');
  await expect(pill).toBeInViewport();
  await expect(posts.filter({ hasText: text })).toHaveCount(0);

  // Sang trang khác rồi quay lại: bài mới vẫn không tự chen lên đầu.
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lớp học' }).click();
  await expect(page).toHaveURL(/\/classes$/);
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Bảng tin' }).click();
  await expect(pill).toHaveText('Có 2 bài viết mới');
  await expect(posts.filter({ hasText: text })).toHaveCount(0);

  await pill.click();
  await expect(posts.first()).toContainText(`${text} hai`);
  await expect(posts.nth(1)).toContainText(`${text} một`);
  await expect(pill).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('bấm xem bài mới lúc mất mạng: giữ nguyên danh sách, bấm lại được', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await openFeed(page);
  const posts = page.getByTestId('post');
  const pill = page.getByTestId('new-posts');
  const text = `mat-mang-${Date.now()}`;
  await createPost(page, text);
  await page.clock.fastForward(61_000);
  await expect(pill).toHaveText('Có 1 bài viết mới');
  const before = await posts.count();

  await page.route('**/api/feed?*', (r) => r.abort());
  await pill.click();
  await expect(pill).toHaveText('Chưa tải được, bấm để thử lại');
  expect(await posts.count()).toBe(before);

  await page.unroute('**/api/feed?*');
  await pill.click();
  await expect(posts.first()).toContainText(text);
  await expect(pill).toHaveCount(0);
});

test('thả cảm xúc, xóa bài rồi sang trang khác và quay lại: vẫn đúng', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const text = `nho-${Date.now()}`;
  await createPost(page, `${text} giữ`);
  await createPost(page, `${text} xóa`);
  await page.goto('/');
  const kept = page.getByTestId('post').filter({ hasText: `${text} giữ` });
  const removed = page.getByTestId('post').filter({ hasText: `${text} xóa` });
  await kept.getByRole('button', { name: 'Thích', exact: true }).click();
  await expect(kept.getByTestId('like-count')).toHaveText('1');
  await removed.getByRole('button', { name: /^Tùy chọn/ }).click();
  await page.getByRole('menuitem', { name: /^Xóa/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Xóa/ }).click();
  await expect(removed).toHaveCount(0);

  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lớp học' }).click();
  await expect(page).toHaveURL(/\/classes$/);
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Bảng tin' }).click();
  await expect(kept.getByTestId('like-count')).toHaveText('1');
  await expect(kept.getByRole('button', { name: 'Bỏ thích' })).toBeVisible();
  await expect(removed).toHaveCount(0);
});

test('tải tiếp bị lỗi: báo ở cuối danh sách, không gọi lặp, bấm "Thử lại" thì tải tiếp', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await fillFeed(page);
  let calls = 0;
  await page.route('**/api/feed?*cursor=*', (r) => {
    calls++;
    return r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } });
  });
  await page.goto('/');
  const posts = page.getByTestId('post');
  await expect(posts).toHaveCount(20);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const retry = page.getByRole('button', { name: 'Thử lại' });
  await expect(retry).toBeInViewport();
  await expect(page.getByText('Không tải thêm được bài viết.')).toBeVisible();
  const after = calls;
  await page.waitForTimeout(2500);
  expect(calls).toBe(after);

  await page.unroute('**/api/feed?*cursor=*');
  await retry.click();
  await expect.poll(() => posts.count()).toBeGreaterThan(20);
  await expect(retry).toHaveCount(0);
});

/** PNG xám một màu, đúng định dạng. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // 8 bit, thang xám
  const pixels = Buffer.alloc((width + 1) * height, 0x99);
  for (let y = 0; y < height; y++) pixels[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('ảnh đơn chừa sẵn đúng chỗ trước khi tải xong', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const text = `anh-${Date.now()}`;
  const up = await page.request.post('/api/uploads', {
    multipart: { file: { name: 'doc.png', mimeType: 'image/png', buffer: png(800, 1000) } },
  });
  await createPost(page, text, { imageIds: [((await up.json()) as { id: string }).id] });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/attachments/*/content', async (r) => {
    await held;
    await r.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const img = page.getByTestId('post').filter({ hasText: text }).getByRole('img', { name: 'Ảnh trong bài viết' });
  const box = async () => (await img.boundingBox())!;
  const loaded = () => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
  await img.scrollIntoViewIfNeeded();
  expect(await loaded()).toBe(false);
  const before = await box();
  expect(before.height).toBeCloseTo((before.width * 1000) / 800, 0);
  release();
  await expect.poll(loaded).toBe(true);
  expect((await box()).height).toBeCloseTo(before.height, 0);
});
