import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { expectFocusKept, loginDemo } from './helpers';

const PHONE = { width: 375, height: 800 };
const LAPTOP = { width: 1280, height: 800 };
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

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
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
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
  expect(box.x).toBeCloseTo(at.x, 0);
  expect(box.y + box.height).toBeCloseTo(at.y - 8, 0);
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

const busyServer = { status: 500, json: { message: 'Máy chủ bận.' } };
/** Lời gọi `method` tới `path` chạy `ms` rồi báo lỗi 500. */
const failSlowly = (page: Page, path: string | RegExp, method: string, ms = 1500) =>
  page.route(path, async (r) => {
    if (r.request().method() !== method) return r.fallback();
    await new Promise((ok) => setTimeout(ok, ms));
    await r.fulfill(busyServer);
  });

async function makeGroup(page: Page, input: object = {}) {
  const name = `Nhóm thử ${Date.now()}`;
  const res = await page.request.post('/api/groups', { data: { name, visibility: 'PUBLIC', ...input } });
  return { id: ((await res.json()) as { id: string }).id, name };
}

/** Mọi mục của menu nằm trọn trong màn hình và không bị gì che. */
async function expectMenuUsable(page: Page) {
  const items = page.getByRole('menuitem');
  await settled(page.getByRole('menu'));
  expect(await items.count()).toBeGreaterThan(0);
  for (const item of await items.all()) {
    await expect(item).toBeInViewport({ ratio: 1 });
    await item.click({ trial: true, timeout: 1000 });
  }
}

for (const size of [PHONE, { width: 320, height: 640 }, LAPTOP]) {
  test(`${size.width}px: menu của tin mình gửi nằm trọn màn hình, kể cả tin ở đỉnh khung; cuộn khung chat thì đi theo nút, nút khuất thì đóng`, async ({ page }) => {
    await page.setViewportSize(size);
    await loginDemo(page);
    const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
    const { id } = items.find((c) => c.type === 'SECTION')!;
    const mark = `Tin thử menu ${Date.now()}`;
    for (let i = 0; i < 20; i++) {
      await page.request.post(`/api/conversations/${id}/messages`, { data: { clientId: `${mark}-${i}`, body: `${mark}-${i}.` } });
    }
    await page.goto(`/chat/${id}`);
    const list = page.getByTestId('message-list');
    const menuOf = (i: number) =>
      page.getByTestId('message').filter({ hasText: `${mark}-${i}.` }).getByRole('button', { name: 'Tùy chọn cho tin nhắn của bạn' });
    await expect(menuOf(19)).toBeInViewport();
    await menuOf(19).click();
    await expectMenuUsable(page);
    await page.keyboard.press('Escape');
    await expect(menuOf(19)).toBeFocused();

    // Kéo một tin lên sát đỉnh khung chat: phía trên không đủ chỗ nên menu phải mở xuống.
    await menuOf(1).evaluate((el) => {
      const box = el.closest('[data-testid=message-list]')!;
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
    });
    await menuOf(1).click();
    await expectMenuUsable(page);
    const gap = async () => {
      const [at, menu] = [(await menuOf(1).boundingBox())!, (await page.getByRole('menu').boundingBox())!];
      return Math.round(menu.y > at.y ? menu.y - at.y - at.height : at.y - menu.y - menu.height);
    };
    expect(await gap()).toBe(8);
    await list.evaluate((el) => el.scrollBy(0, -40));
    await expect.poll(gap).toBe(8);
    await expectMenuUsable(page);
    await list.evaluate((el) => el.scrollBy(0, 200));
    await expect(page.getByRole('menu')).toBeHidden();
  });
}

test('1280px: menu của tin mình gửi trong cửa sổ chat nhỏ không bị cửa sổ cắt mất', async ({ page }) => {
  await page.setViewportSize(LAPTOP);
  await loginDemo(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Đoạn chat/ }).click();
  await page.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
  const dock = page.getByTestId('chat-dock');
  const body = `Tin cửa sổ nhỏ ${Date.now()}`;
  await dock.getByLabel('Nhập tin nhắn').fill(body);
  await page.keyboard.press('Enter');
  await dock.getByTestId('message').filter({ hasText: body }).getByRole('button', { name: 'Tùy chọn cho tin nhắn của bạn' }).click();
  await expectMenuUsable(page);
});

/** Mở hộp giải tán, gõ đúng tên và bấm; máy chủ trả lỗi 500 sau 1,5 giây. */
async function disbandSlowly(page: Page) {
  await loginDemo(page);
  const { id, name } = await makeGroup(page);
  await failSlowly(page, `**/api/groups/${id}`, 'DELETE');
  await page.goto(`/groups/${id}?tab=manage`);
  await page.getByRole('main').getByRole('button', { name: 'Giải tán nhóm' }).click();
  const dialog = page.getByRole('dialog', { name: 'Giải tán nhóm?' });
  await dialog.getByLabel('Gõ lại tên nhóm').fill(name);
  await settled(dialog);
  await dialog.getByRole('button', { name: 'Giải tán nhóm' }).click();
  await expect(dialog.locator('[aria-busy=true]')).toBeVisible();
  return dialog;
}

test('đang giải tán nhóm: khóa "Hủy", nhấn Esc nhiều lần hộp vẫn còn và báo lỗi ngay trong hộp', async ({ page }) => {
  const dialog = await disbandSlowly(page);
  await expect(dialog.getByRole('button', { name: 'Hủy' })).toBeDisabled();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(dialog.locator('[aria-busy=true]')).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText('Máy chủ bận.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

/** Phím Esc đi thẳng tới trình duyệt như nút Back của Android: trang không chặn được, và nhấn lần hai là bị ép đóng. */
const escUnstoppable = (page: Page) =>
  page.evaluate(() => window.addEventListener('keydown', (e) => e.stopImmediatePropagation(), { capture: true }));

test('đang giải tán nhóm mà trình duyệt ép đóng: hộp hiện lại và vẫn báo lỗi', async ({ page }) => {
  const dialog = await disbandSlowly(page);
  await escUnstoppable(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog.getByRole('alert')).toContainText('Máy chủ bận.');
  await expect(dialog).toBeVisible();
});

test('đang soạn bài mà trình duyệt ép đóng: chọn ở lại thì hộp hiện lại, chữ còn nguyên', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  page.on('dialog', (d) => void d.dismiss());
  const dialog = await openComposer(page);
  await dialog.getByLabel('Nội dung').fill('Chữ đang gõ');
  await escUnstoppable(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Chữ đang gõ');
  await expect(dialog).toBeVisible();
});

test('đang đăng bài mà trình duyệt ép đóng: hộp hiện lại, báo lỗi, rồi vẫn đóng được như thường', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  page.on('dialog', (d) => void d.accept());
  await failSlowly(page, '**/api/posts', 'POST');
  const dialog = await openComposer(page);
  await dialog.getByLabel('Nội dung').fill('Bài gửi chậm');
  await dialog.locator('button[type=submit]').click();
  await escUnstoppable(page);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Bài gửi chậm');
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await page.waitForTimeout(500);
  await expect(dialog).toBeHidden();
});

test('đang gửi báo cáo: khóa "Hủy", Esc không đóng; lỗi thì chữ còn nguyên', async ({ page }) => {
  await failSlowly(page, '**/api/reports', 'POST');
  const dialog = await openReport(page, await openFeedWithPost(page));
  await dialog.getByLabel('Lý do báo cáo').fill('Sai sự thật');
  await dialog.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect(dialog.getByRole('button', { name: 'Hủy' })).toBeDisabled();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Lý do báo cáo')).toHaveValue('Sai sự thật');
});

test('xóa bài gặp lỗi: hộp còn đó và lỗi hiện trong hộp', async ({ page }) => {
  await loginDemo(page);
  const body = `Bài xóa lỗi ${Date.now()}`;
  await page.request.post('/api/posts', { data: { topic: 'LIFE', body } });
  await failSlowly(page, '**/api/posts/*', 'DELETE', 300);
  await page.goto('/');
  await page.getByRole('article').filter({ hasText: body }).getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  const dialog = page.getByRole('dialog', { name: 'Xóa bài viết?' });
  await dialog.getByRole('button', { name: 'Xóa' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Máy chủ bận.');
});

test('từ chối bài gặp lỗi: hộp còn đó và lỗi hiện trong hộp', async ({ page }) => {
  await loginDemo(page, 'sv2@demo.test');
  const { id: userId } = (await (await page.request.get('/api/me')).json()) as { id: string };
  await loginDemo(page);
  const { id } = await makeGroup(page, { approvePosts: true });
  await page.request.post(`/api/groups/${id}/invites`, { data: { userId } });
  await loginDemo(page, 'sv2@demo.test');
  await page.request.post(`/api/groups/${id}/join`);
  await page.request.post(`/api/groups/${id}/posts`, { data: { topic: 'LIFE', body: 'Bài chờ duyệt', imageIds: [] } });
  await loginDemo(page);
  await failSlowly(page, '**/reject', 'POST', 300);
  await page.goto(`/groups/${id}?tab=manage`);
  await page.getByRole('article').getByRole('button', { name: 'Từ chối' }).click();
  const dialog = page.getByRole('dialog', { name: 'Từ chối bài này?' });
  await dialog.getByRole('button', { name: 'Từ chối bài' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Máy chủ bận.');
});

for (const height of [800, 220]) {
  test(`1280×${height}: lăn chuột trong bảng "Đoạn chat" thì trang đứng yên và bảng không đóng`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    await openFeedWithPost(page);
    await page.getByRole('button', { name: /^Đoạn chat/ }).click();
    const panel = page.getByRole('dialog', { name: /^Đoạn chat/ });
    await settled(panel);
    expect(await panel.evaluate((p) => p.scrollHeight > p.clientHeight)).toBe(height === 220);
    await panel.hover();
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(100);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(panel).toBeVisible();
  });
}

test('xoay máy: tab đang chọn vẫn nằm trọn trong hàng; tự cuộn hàng tab thì không bị kéo về', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await loginDemo(page);
  await page.goto('/community');
  const list = page.getByRole('tablist', { name: 'Chuyên mục cộng đồng' });
  const last = list.getByRole('tab').last();
  await last.click();
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(last).toBeInViewport({ ratio: 1 });
  await list.evaluate((el) => (el.scrollLeft = 0));
  await page.waitForTimeout(300);
  expect(await list.evaluate((el) => el.scrollLeft)).toBe(0);
});

test('đồng ý bỏ bài đang soạn: mở lại thì trống; hủy hộp chọn ảnh thì không bị coi là đóng', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  const asked: string[] = [];
  page.on('dialog', (d) => {
    asked.push(d.message());
    void d.accept();
  });
  const dialog = await openComposer(page);
  await dialog.getByLabel('Nội dung').fill('Chữ sẽ bỏ');
  await dialog.getByTestId('post-images').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByRole('img', { name: 'a.png' })).toBeVisible();
  // Trình duyệt báo như vậy khi đóng hộp chọn tệp mà không chọn gì.
  await dialog.getByTestId('post-images').evaluate((el) => el.dispatchEvent(new Event('cancel', { bubbles: true })));
  expect(asked).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(dialog).toBeHidden();
  expect(asked).toHaveLength(1);
  await openComposer(page);
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('');
  await expect(dialog.getByRole('img', { name: 'a.png' })).toHaveCount(0);
});

test('tab của nhóm và của lớp đổi ngay dù mạng chậm, mũi tên hai lần đi hai tab, Back về trang trước', async ({ page }) => {
  await loginDemo(page);
  const { id } = await makeGroup(page);
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto('/groups');
  await page.goto(`/groups/${id}`);
  const tabs = page.getByRole('tablist', { name: 'Mục trong nhóm' }).getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  // Mọi lần tải lại trang qua máy chủ Next đều trễ.
  const slow = (r: Route) => new Promise((ok) => setTimeout(ok, 2000)).then(() => r.fallback());
  await page.route(/[?&]_rsc=/, slow);
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true', { timeout: 500 });
  await expect(tabs.nth(2)).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/groups/${id}\\?tab=members$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/groups$/);

  await page.goto(`/classes/${items[0].id}`);
  const members = page.getByRole('tab', { name: 'Thành viên' });
  await members.click();
  await expect(members).toHaveAttribute('aria-selected', 'true', { timeout: 500 });
  await expect(page).toHaveURL(/\?tab=members$/);
});

for (const size of ['100%', '200%'])
  test(`hộp Tạo nhóm phải cuộn, chữ ${size}: nút không đè lên dòng giải thích`, async ({ page }) => {
    await loginDemo(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/groups');
    await page.addStyleTag({ content: `html { font-size: ${size} }` });
    await page.getByRole('button', { name: 'Tạo nhóm' }).click();
    const form = page.getByRole('dialog', { name: 'Tạo nhóm' });
    // Đo trong cùng một lúc vì hộp còn đang trượt lên.
    const gap = await form.getByText('chờ trưởng hoặc phó nhóm duyệt').evaluate((hint) => {
      const button = hint.closest('form')!.querySelector('button[type=submit]')!;
      return button.getBoundingClientRect().top - hint.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
  });

test('nút nằm trong khung có hiệu ứng lặp mãi: bấm vẫn mở được menu', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const post = await openFeedWithPost(page);
  await post.evaluate((el) => el.animate([{ opacity: 1 }, { opacity: 0.99 }], { duration: 500, iterations: Infinity }));
  await post.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
  await expect(page.getByRole('menuitem').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('menu "⋯": mũi tên, Home, End đi giữa các mục; Esc trả tiêu điểm về nút', async ({ page }) => {
  const post = await openFeedWithPost(page);
  const button = post.getByRole('button', { name: 'Tùy chọn cho bài viết' });
  await button.focus();
  await page.keyboard.press('Enter');
  const items = page.getByRole('menuitem');
  const last = (await items.count()) - 1;
  expect(last).toBeGreaterThan(0);
  for (const [key, i] of [['ArrowDown', 0], ['ArrowDown', 1], ['End', last], ['ArrowDown', 0], ['ArrowUp', last], ['Home', 0]] as const) {
    await page.keyboard.press(key);
    await expect(items.nth(i), key).toBeFocused();
  }
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await expect(items.nth(last)).toBeFocused();
});

test('lưu bài sửa, thả cảm xúc bằng bàn phím: tiêu điểm ở lại nút vừa dùng', async ({ page }) => {
  await loginDemo(page);
  const body = `Tiêu điểm ${Date.now()}`;
  expect((await page.request.post('/api/posts', { data: { topic: 'LIFE', body } })).ok()).toBeTruthy();
  await page.goto('/');
  const post = page.getByRole('article').filter({ hasText: body });
  const more = post.getByRole('button', { name: /^Tùy chọn cho bài viết/ });
  await more.click();
  await page.getByRole('menuitem', { name: 'Sửa bài viết' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sửa bài viết' });
  await dialog.getByLabel('Nội dung').fill(`${body} đã sửa`);
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(post).toContainText('đã sửa');
  await expect(more).toBeFocused();

  const like = post.getByRole('button', { name: 'Thích', exact: true });
  await like.focus();
  await page.keyboard.press('ArrowUp');
  const heart = post.getByRole('toolbar').getByRole('button').nth(1);
  await heart.focus();
  await page.keyboard.press('Enter');
  const mine = post.getByRole('button', { name: /^Bỏ / });
  await expect(mine).toBeFocused();
  await expect(post.getByTestId('like-count')).toHaveText('1');
  await expect(mine).toBeEnabled();
  await expect(mine).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(like).toBeFocused();
});

test('"Thử lại" xong thì tiêu điểm về vùng nội dung, trang nào cũng vậy; đang thử thì ở lại nút', async ({ page }) => {
  test.slow(); // chín trang, trang nào cũng phải chờ lần tự thử lại: sát hạn 30 giây
  await loginDemo(page);
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const [{ id, course }] = items;
  for (const [path, api] of [
    ['/', /\/api\/feed/],
    ['/classes', /\/api\/sections$/],
    [`/classes/${id}`, /\/api\/sections\/[^/]+$/],
    [`/classes/${id}?tab=documents`, /\/documents/],
    [`/courses/${course.id}?tab=qa`, /\/questions/],
    ['/calendar', /\/api\/deadlines$/],
    ['/market', /\/api\/market\/listings\?/],
    ['/groups', /\/api\/groups/],
    ['/notifications', /\/api\/notifications/],
  ] as const) {
    let broken = true;
    const handler = async (r: Route) => {
      await new Promise((ok) => setTimeout(ok, 300));
      if (broken) await r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } });
      else await r.continue();
    };
    await page.route(api, handler);
    await page.goto(path);
    const retry = page.getByRole('main').getByRole('button', { name: /^(Thử lại|Đang thử lại…)$/ });
    await expect(retry.first(), path).toBeVisible();
    broken = false;
    await retry.first().press('Enter');
    await expect(page.getByRole('button', { name: 'Đang thử lại…' }).first()).toBeFocused();
    await expect(retry).toHaveCount(0);
    await page.waitForTimeout(300);
    await expectFocusKept(page, path);
    await page.unroute(api, handler);
  }
});

test('bấm vào chỗ trống rồi nút vừa dùng biến mất: không tự kéo tiêu điểm hay cuộn trang', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/settings/appearance');
  await page.getByRole('radio').first().focus();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.waitForTimeout(100);
  await page.getByRole('radio').first().evaluate((el) => el.remove());
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
