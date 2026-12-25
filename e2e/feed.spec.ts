import { expect, test, type Page } from '@playwright/test';
import { crc32, deflateSync } from 'node:zlib';
import type { PostDto } from '@utt/shared';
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

test('đang lọc chủ đề nào thì hộp Tạo bài viết chọn sẵn chủ đề đó', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  const topic = dialog.getByLabel('Chủ đề');
  const open = () => page.getByRole('button', { name: /bạn đang nghĩ gì/ }).click();
  const filter = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await filter('Sự kiện');
  await open();
  await expect(topic).toHaveValue('EVENT');
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await filter('Tất cả');
  await open();
  await expect(topic).toHaveValue('STUDY');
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

test('nút báo bài mới ở đầu trang: không che hàng chủ đề, không che chữ bài đầu, không đẩy bài đang đọc', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await createPost(page, `bai-dau-${Date.now()}`);
  await openFeed(page);
  const pill = page.getByTestId('new-posts');
  const first = page.getByTestId('post').first();
  const before = (await first.boundingBox())!.y;
  await createPost(page, `moi-${Date.now()}`);
  await page.clock.fastForward(61_000);
  await expect(pill).toBeInViewport();
  expect((await first.boundingBox())!.y).toBe(before);
  const topics = (await page.getByRole('group', { name: 'Lọc theo chủ đề' }).getByRole('button').first().boundingBox())!;
  const button = (await pill.boundingBox())!;
  const name = (await first.getByRole('link').first().boundingBox())!;
  expect(button.height).toBeGreaterThanOrEqual(44);
  expect(button.y).toBeGreaterThanOrEqual(topics.y + topics.height);
  expect(button.y + button.height).toBeLessThanOrEqual(name.y);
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

/** Thay bài đầu bảng tin bằng nhiều biến thể của nó, để thử cách hiện mà không cần dựng từng loại bài. */
async function feedOf(page: Page, variants: object[]) {
  await createPost(page, `mau-${Date.now()}`);
  const { items } = (await (await page.request.get('/api/feed?limit=1')).json()) as { items: PostDto[] };
  const list = variants.map((v, i) => ({ ...items[0], id: `thu-${i}`, ...v }));
  await page.route('**/api/feed?*', (r) => r.fulfill({ json: { items: list, nextCursor: null } }));
  await page.goto('/');
  return page.getByTestId('post');
}

test('ô màu chỉ dành cho bài ngắn của sinh viên; chữ dài liền không tràn ô, nhãn và nút duyệt vẫn thấy', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { id: userId } = (await (await page.request.get('/api/me')).json()) as { id: string };
  const author = { id: userId, name: 'Nguyễn Văn An', role: 'STUDENT', avatarUrl: null };
  const group = { id: 'nhom', name: 'Nhóm thử' };
  const posts = await feedOf(page, [
    { body: 'Căng tin nhà B có trà đào mới, ngon bất ngờ.' },
    { body: 'x'.repeat(85) },
    { body: '🎉👨‍👩‍👧‍👦😆' },
    { body: 'Ngắn nhưng đang chờ duyệt', group, pending: true, canModerate: true },
    { body: 'a'.repeat(86) },
    { body: 'Hai\ndòng' },
    { body: 'Có ảnh', images: [{ id: 'anh', width: 10, height: 10 }] },
    { body: 'Của giảng viên', author: { ...author, role: 'LECTURER' } },
    { body: 'Của trang', page: { id: 'trang', name: 'CLB Sách' } },
  ]);
  await expect(posts).toHaveCount(9);
  for (let i = 0; i < 9; i++) await expect(posts.nth(i).getByTestId('post-tint'), `bài ${i}`).toHaveCount(i < 4 ? 1 : 0);
  for (let i = 0; i < 4; i++) {
    const [text, box] = await posts.nth(i).getByTestId('post-tint').evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.querySelector('p')!);
      return [range, el].map((x) => x.getBoundingClientRect().toJSON() as DOMRect);
    });
    expect(text.right).toBeLessThanOrEqual(box.right);
    expect(text.bottom).toBeLessThanOrEqual(box.bottom);
  }
  for (const name of ['Duyệt bài', 'Từ chối']) await expect(posts.nth(3).getByRole('button', { name })).toBeVisible();
  await expect(posts.nth(3).getByText('Đang chờ duyệt', { exact: true })).toBeVisible();
});

const deadline = (id: string, hours: number, more: object = {}) => ({
  id,
  sectionId: 'lop',
  title: `Bài tập ${id}`,
  kind: 'SUBMISSION',
  dueAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
  courseName: 'Cơ sở dữ liệu',
  sectionCode: '02',
  ...more,
});

test('hạn gần nhất nằm trên ô soạn bài, tên dài vẫn đủ giờ và ngày; từ 1280px chỉ có ở cột phải', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const long = 'Bài tập lớn thiết kế cơ sở dữ liệu quản lý thư viện trường đại học '.repeat(2).trim();
  const first = deadline('gan', 24, { title: long, courseName: `Phân tích ${long}` });
  const items = [deadline('qua', -1), first, deadline('xa', 100)];
  await page.route('**/api/deadlines', (r) => r.fulfill({ json: { items, nextCursor: null } }));
  const box = page.getByRole('region', { name: 'Hạn gần nhất' });
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
      .formatToParts(new Date(first.dueAt))
      .map((x) => [x.type, x.value]),
  );
  const when = `${p.hour}:${p.minute} ${p.day}/${p.month}`;
  for (const width of [320, 375, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(box).toContainText(long);
    await expect(box).toContainText('Ngày mai');
    const time = (await box.getByText(when).boundingBox())!;
    const card = (await box.boundingBox())!;
    expect(time.x + time.width).toBeLessThanOrEqual(card.x + card.width);
    const ask = (await page.getByRole('button', { name: /bạn đang nghĩ gì/ }).boundingBox())!;
    expect(card.y + card.height).toBeLessThanOrEqual(ask.y);
    expect(await box.getByTestId('date-box').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      await page.evaluate(() => {
        const el = document.body.appendChild(document.createElement('i'));
        el.style.color = 'var(--accent-soft)';
        return getComputedStyle(el).color;
      }),
    );
    await expect(box.getByRole('link', { name: 'Xem lịch' })).toHaveAttribute('href', '/calendar');
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(box).toBeHidden();
  const rail = page.getByRole('complementary', { name: 'Bên lề' });
  await expect(rail.getByTestId('date-box')).toHaveCount(2);
  await expect(rail).toContainText(when);
});

for (const [name, reply, text, action] of [
  ['không có hạn nào', { json: { items: [], nextCursor: null } }, 'Chưa có hạn nộp nào sắp tới', 'Xem lịch'],
  ['máy chủ lỗi', { status: 500, body: 'x' }, 'Không tải được hạn nộp', 'Thử lại'],
] as const) {
  test(`hạn gần nhất, ${name}: vẫn giữ chỗ nên bài không nhảy lên, có "${action}"`, async ({ page }) => {
    await loginDemo(page, 'sv1@demo.test');
    let fixed = false;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/deadlines', async (r) => {
      await held;
      await r.fulfill(fixed ? { json: { items: [deadline('gan', 24)], nextCursor: null } } : reply);
    });
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const post = page.getByTestId('post').first();
      await expect(post).toBeVisible();
      const y = async () => (await post.boundingBox())!.y;
      const before = await y();
      release();
      const box = page.getByRole('region', { name: 'Hạn gần nhất' });
      await expect(box).toContainText(text, { timeout: 15_000 });
      expect(await y()).toBe(before);
      const target = box.getByRole(action === 'Xem lịch' ? 'link' : 'button', { name: action });
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const big = await page.addStyleTag({ content: 'html { font-size: 200%; }' });
      const [card, button] = [(await box.boundingBox())!, (await target.boundingBox())!];
      expect(button.x + button.width, 'chữ 200%').toBeLessThanOrEqual(card.x + card.width);
      await big.evaluate((el) => (el as Element).remove());
      if (width === 320 || action === 'Xem lịch') continue;
      fixed = true;
      await target.click();
      await expect(box).toContainText('Bài tập gan');
      expect(await y()).toBe(before);
    }
  });
}

test('hạn nộp tới chậm 2 giây: bài đang hiện không bị đẩy; mở bài từ thông báo thì bài đó nằm trên cùng', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await createPost(page, `cham-${Date.now()}`);
  await page.route('**/api/deadlines', async (r) => {
    await new Promise((done) => setTimeout(done, 2000));
    await r.fulfill({ json: { items: [deadline('gan', 24), deadline('xa', 100)], nextCursor: null } });
  });
  await page.goto('/');
  const post = page.getByTestId('post').first();
  await expect(post).toBeVisible();
  const box = page.getByRole('region', { name: 'Hạn gần nhất' });
  await expect(box).toHaveCount(0);
  const before = (await post.boundingBox())!.y;
  await expect(box).toBeVisible();
  expect((await post.boundingBox())!.y).toBe(before);

  const { items } = (await (await page.request.get('/api/feed?limit=5')).json()) as { items: PostDto[] };
  await page.goto(`/?post=${items[4].id}`);
  const focused = page.getByTestId('focused-post').getByTestId('post');
  await expect(focused).toBeInViewport();
  await expect(box).toBeVisible();
  await expect(focused).toBeInViewport({ ratio: 0.5 });
  expect((await focused.boundingBox())!.y).toBeLessThan((await box.boundingBox())!.y);
});

test('đăng xong mà mất mạng đúng lúc tải lại: bài đang có còn nguyên và có lời báo', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const text = `con-nguyen-${Date.now()}`;
  await createPost(page, text);
  await page.goto('/');
  const old = page.getByTestId('post').filter({ hasText: text });
  await expect(old).toBeVisible();
  await page.route('**/api/feed?*', (r) => r.abort());
  await page.getByRole('button', { name: /bạn đang nghĩ gì/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await dialog.getByLabel('Nội dung').fill(`${text} mới`);
  await dialog.getByRole('button', { name: 'Đăng', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Không cập nhật được. Bạn đang xem nội dung đã tải trước đó.')).toBeVisible();
  await expect(old).toBeVisible();
});

test('thả cảm xúc thì nảy một lần; bài đã hiện không mờ vào lại khi danh sách tải lại', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener('animationstart', (e) => {
      if ((e.target as Element).closest('[data-testid=post]')) seen.push(e.animationName);
    });
  });
  await loginDemo(page, 'sv1@demo.test');
  const text = `nay-${Date.now()}`;
  await createPost(page, text);
  await page.goto('/');
  const post = page.getByTestId('post').filter({ hasText: text });
  await expect(post).toBeVisible();
  const count = (name: string) => page.evaluate((n) => (window as unknown as { seen: string[] }).seen.filter((x) => x === n).length, name);
  await expect.poll(() => count('fade-in')).toBeGreaterThan(0);
  const shown = await count('fade-in');
  expect(await count('pop')).toBe(0);
  await post.getByRole('button', { name: 'Thích', exact: true }).click();
  await expect(post.getByRole('button', { name: 'Bỏ thích' })).toBeVisible();
  await expect.poll(() => count('pop')).toBe(1);

  await page.getByRole('button', { name: /bạn đang nghĩ gì/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await dialog.getByLabel('Nội dung').fill(`${text} thêm`);
  await dialog.getByRole('button', { name: 'Đăng', exact: true }).click();
  await expect(page.getByTestId('post').first()).toContainText(`${text} thêm`);
  await expect.poll(() => count('fade-in')).toBe(shown + 1);
  expect(await count('pop')).toBe(1);
});

test('ô bình luận cao lên theo chữ, tối đa thì cuộn; gửi xong thu lại', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  const card = page.getByTestId('post').first();
  await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
  const box = card.getByLabel('Viết bình luận');
  const size = () => box.evaluate((el) => ({ height: el.clientHeight, cut: el.scrollHeight - el.clientHeight }));
  const { height: one } = await size();
  await box.fill('Dòng một khá dài để tự xuống dòng ở điện thoại\nDòng hai\nDòng ba');
  expect((await size()).cut).toBeLessThanOrEqual(1);
  expect((await size()).height).toBeGreaterThan(one * 2);
  await box.fill('dòng\n'.repeat(30));
  expect((await size()).height).toBeLessThanOrEqual(160);
  await box.fill(`Gọn ${Date.now()}\nhai dòng`);
  await card.getByRole('button', { name: 'Gửi bình luận' }).click();
  await expect(box).toHaveValue('');
  expect((await size()).height).toBe(one);
});

test('gửi bình luận bằng nút: gửi được hay hỏng thì tiêu điểm vẫn ở khung bình luận', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  const card = page.getByTestId('post').first();
  await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
  const box = card.getByLabel('Viết bình luận');
  const button = card.getByRole('button', { name: 'Gửi bình luận' });
  await expect(button).toBeDisabled();
  const kept = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const text = `Bấm bằng phím ${Date.now()}`;
  await box.fill(text);
  await button.press('Enter');
  await expect(box).toHaveValue('');
  await expect(card.getByTestId('comment').filter({ hasText: text })).toHaveCount(1);
  expect(await kept()).toMatch(/bình luận/);
  await page.route('**/api/posts/*/comments', (r) => r.fulfill({ status: 500, json: { message: 'Máy chủ bận.' } }));
  await box.fill(text);
  await button.press('Enter');
  await expect(card.getByRole('alert')).toHaveText('Máy chủ bận.');
  await expect(box).toHaveValue(text);
  expect(await kept()).toMatch(/bình luận/);
});

test('bài đang mở mà không còn được xem: bình luận cũ mất, chữ đang viết còn; chưa viết gì thì ô cũng mất', async ({ page }) => {
  await loginDemo(page);
  const { id } = (await (await page.request.post('/api/posts', { data: { topic: 'LIFE', body: `Bài ${Date.now()}` } })).json()) as PostDto;
  await page.request.post(`/api/posts/${id}/comments`, { data: { body: 'bình luận cũ' } });
  await page.goto('/');
  const card = page.getByTestId('post').first();
  await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
  await expect(card.getByTestId('comment')).toHaveCount(1);
  const box = card.getByLabel('Viết bình luận');
  await box.fill('đang viết');
  const missing = { status: 404, json: { code: 'NOT_FOUND', message: 'Không tìm thấy bài viết này.' } };
  await page.route('**/api/posts/*/comments?*', (r) => r.fulfill(missing));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect(card.getByText('Không tìm thấy bài viết này.')).toBeVisible();
  await expect(card.getByTestId('comment')).toHaveCount(0);
  await expect(box).toHaveValue('đang viết');
  await box.fill('');
  await expect(box).toHaveCount(0);
});

for (const width of [375, 1280])
  test(`ô bình luận ở ${width}px, chữ 200%: ô trống cao một dòng, đủ rộng để đọc; chữ thường thì nút vẫn cùng hàng`, async ({ page }) => {
    await loginDemo(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const card = page.getByTestId('post').first();
    await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
    const box = card.getByLabel('Viết bình luận');
    const measure = async () => {
      const [b, s] = [(await box.boundingBox())!, (await card.getByRole('button', { name: 'Gửi bình luận' }).boundingBox())!];
      const words = await box.evaluate((el) => {
        const css = getComputedStyle(el);
        return (el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)) / parseFloat(css.fontSize);
      });
      return { height: b.height, words, sameRow: s.y < b.y + b.height && s.x >= b.x + b.width - 1 };
    };
    const normal = await measure();
    expect(normal.height).toBe(44);
    expect(normal.sameRow).toBe(true);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await box.fill('a');
    await box.fill('');
    const big = await measure();
    expect(big.height).toBeLessThanOrEqual(88);
    expect(big.words, 'bề rộng cho chữ, tính bằng cỡ chữ').toBeGreaterThan(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
