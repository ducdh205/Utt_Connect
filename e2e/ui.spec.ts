import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const PHONE = { width: 375, height: 800 };
const LAPTOP = { width: 1280, height: 800 };

/** sv2 đăng một bài, rồi sv1 mở bảng tin và thấy bài đó trên cùng. */
async function openFeedWithPost(page: Page): Promise<Locator> {
  const body = `Bài thử hộp thoại ${Date.now()}`;
  await loginDemo(page, 'sv2@demo.test');
  expect((await page.request.post('/api/posts', { data: { topic: 'LIFE', body } })).ok()).toBeTruthy();
  await loginDemo(page);
  await page.goto('/');
  const post = page.getByRole('article').filter({ hasText: body });
  await expect(post).toBeVisible();
  return post;
}

const settled = (el: Locator) => el.evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)).then(() => undefined));

async function openReport(page: Page, post: Locator) {
  await post.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
  await page.getByRole('menuitem', { name: 'Báo cáo' }).click();
  const dialog = page.getByRole('dialog', { name: 'Báo cáo bài viết' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openComposer(page: Page) {
  await page.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  return page.getByRole('dialog', { name: 'Tạo bài viết' });
}

for (const size of [PHONE, LAPTOP]) {
  test(`${size.width}px: hộp báo cáo nằm đúng chỗ, Esc thì đóng và trả tiêu điểm về nút đã bấm`, async ({ page }) => {
    await page.setViewportSize(size);
    const post = await openFeedWithPost(page);
    const dialog = await openReport(page, post);
    await settled(dialog);
    const box = (await dialog.boundingBox())!;
    if (size === PHONE) {
      expect(box.y + box.height).toBeCloseTo(size.height, 0);
      expect(box.width).toBe(size.width);
    } else {
      expect(box.x + box.width / 2).toBeCloseTo(size.width / 2, 0);
      expect(box.y + box.height / 2).toBeCloseTo(size.height / 2, 0);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(post.getByRole('button', { name: 'Tùy chọn cho bài viết' })).toBeFocused();
  });
}

test('hộp đang trượt đóng thì không bấm, không Tab vào và trình đọc không thấy nữa; mở lại thì dùng được', async ({ page }) => {
  const post = await openFeedWithPost(page);
  await page.addStyleTag({ content: ':root { --t-pop: 3s !important; }' });
  const dialog = await openReport(page, post);
  await dialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(dialog).toHaveCount(0, { timeout: 1000 });
  const closing = page.locator('dialog[aria-label="Báo cáo bài viết"]').filter({ visible: true });
  await expect(closing).toHaveCount(1);
  expect(await closing.evaluate((d: HTMLDialogElement) => d.inert)).toBe(true);
  await openReport(page, post);
  await dialog.getByRole('textbox').fill('Nội dung sai sự thật');
  await expect(dialog.getByRole('button', { name: 'Gửi báo cáo' })).toBeEnabled();
});

test('máy đặt giảm chuyển động: hộp thoại hiện ngay, không có hiệu ứng nào chạy', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openReport(page, await openFeedWithPost(page));
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('375×350 (bàn phím mở): thấy ô đang gõ và cuộn tới được nút gửi', async ({ page }) => {
  const dialog = await openReport(page, await openFeedWithPost(page));
  await page.setViewportSize({ width: 375, height: 350 });
  await settled(dialog);
  await expect(dialog.getByLabel('Lý do báo cáo')).toBeInViewport();
  const send = dialog.getByRole('button', { name: 'Gửi báo cáo' });
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport({ ratio: 1 });
});

test('đang đăng bài: nút giữ nguyên bề rộng, báo đang bận, bấm hai lần chỉ gửi một; lỗi thì còn nguyên chữ và gửi lại được', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  let calls = 0;
  await page.route('**/api/posts', async (r) => {
    calls++;
    await new Promise((ok) => setTimeout(ok, 1000));
    await r.fulfill({ status: 500, json: { message: 'Máy chủ bận.' } });
  });
  const dialog = await openComposer(page);
  const text = dialog.getByLabel('Nội dung');
  await text.fill('Bài gửi chậm');
  const send = dialog.locator('button[type=submit]');
  const before = (await send.boundingBox())!.width;
  await send.dblclick();
  await expect(send).toHaveAttribute('aria-busy', 'true');
  await expect(send).toHaveAccessibleName('Đang đăng…');
  expect(Math.abs((await send.boundingBox())!.width - before)).toBeLessThan(1);
  await expect(dialog.getByRole('alert')).toBeVisible();
  expect(calls).toBe(1);
  await expect(text).toHaveValue('Bài gửi chậm');
  await dialog.getByRole('button', { name: 'Đăng', exact: true }).click();
  await expect.poll(() => calls).toBe(2);
});

test('đang soạn bài mà Esc: lần nào cũng hỏi lại, chọn ở lại thì chữ còn nguyên', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    void d.dismiss();
  });
  const dialog = await openComposer(page);
  await dialog.getByLabel('Nội dung').fill('Chữ đang gõ');
  for (const times of [1, 2, 3]) {
    await page.keyboard.press('Escape');
    await expect.poll(() => asked.length).toBe(times);
    await expect(dialog.getByLabel('Nội dung')).toHaveValue('Chữ đang gõ');
    await expect(dialog).toBeVisible();
  }
  expect(asked[0]).toContain('Bỏ bài viết này?');
});

test('375px: mở "Tùy chọn" của bài sát đáy thì vẫn thấy và bấm được mục cuối', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openFeedWithPost(page);
  // Bài ở giữa bảng tin, kéo cho nút nằm ngay trên thanh dưới.
  const more = page.getByRole('article').nth(3).getByRole('button', { name: 'Tùy chọn cho bài viết' });
  await more.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 70));
  await more.click();
  const last = page.getByRole('menuitem').last();
  await settled(page.getByRole('menu'));
  const nav = (await page.getByTestId('bottom-nav').boundingBox())!;
  const box = (await last.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
  await last.click({ trial: true });
});

test('1280px: bảng tài khoản nằm trọn trong màn hình, đóng khi cuộn trang, Esc thì trả tiêu điểm về nút', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await openFeedWithPost(page);
  const button = page.getByRole('button', { name: 'Tài khoản của bạn' });
  const panel = page.getByRole('dialog', { name: 'Tài khoản của bạn' });
  await button.click();
  await settled(panel);
  const box = (await panel.boundingBox())!;
  const at = (await button.boundingBox())!;
  expect(box.x + box.width).toBeCloseTo(at.x + at.width, 0);
  expect(box.y).toBeCloseTo(at.y + at.height + 8, 0);
  await page.mouse.move(640, 500);
  await page.mouse.wheel(0, 300);
  await expect(panel).toBeHidden();
  await button.click();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
});

test('cộng đồng: đang trượt sang tab thứ ba mà bấm tab thứ hai thì tab thứ hai được chọn', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/community');
  const tabs = page.getByRole('tablist', { name: 'Chuyên mục cộng đồng' }).getByRole('tab');
  await tabs.nth(2).click();
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('tabpanel')).toHaveAccessibleName('Gia sư');
  // Vạch dưới nằm đúng dưới tab đang chọn khi đã đứng yên.
  const line = page.getByTestId('tab-line');
  await settled(line);
  const [a, b] = [(await line.boundingBox())!, (await tabs.nth(1).boundingBox())!];
  expect(Math.abs(a.x - b.x)).toBeLessThan(1);
  expect(Math.abs(a.width - b.width)).toBeLessThan(1);
});

test('ô tìm nằm trong khung bo tròn: tiêu điểm hiện ở khung, không vẽ thêm viền vuông bên trong', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/groups');
  const input = page.getByRole('searchbox', { name: 'Tìm hội nhóm' });
  await input.focus();
  await expect(input).toHaveCSS('outline-style', 'none');
  expect(await input.evaluate((el) => getComputedStyle(el.parentElement!).boxShadow)).toContain('rgb(74, 67, 181)');
});
