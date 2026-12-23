import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const FEATURES = ['Bảng tin', 'Tin nhắn', 'Lớp học', 'Tài liệu', 'Hỏi đáp', 'Trợ lý AI', 'Lịch', 'Chợ', 'Hội nhóm'];
const title = (page: Page) => page.getByRole('heading', { level: 1, name: 'Cả trường một chỗ' });
const feed = (page: Page) => page.getByRole('heading', { name: 'Bảng tin' });

async function logIn(page: Page) {
  await page.getByLabel('Email').fill('sv1@demo.test');
  await page.getByLabel('Mã truy cập').fill(process.env.DEMO_PASSCODE ?? 'demo-passcode');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

/** Đủ bốn phần, chín khối không khối nào đè khối nào. */
async function expectWhole(page: Page) {
  await expect(title(page)).toBeVisible();
  for (const name of ['Một ngày ở trường', 'Bạn là ai trong lớp?', 'Vào học thôi']) {
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  }
  await expect(page.getByText('Bản dùng thử')).toBeVisible();
  const boxes = [];
  for (const name of FEATURES) {
    const block = page.getByRole('button', { name, exact: true });
    await expect(block).toBeVisible();
    boxes.push((await block.boundingBox())!);
  }
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
      expect(apart, 'hai khối không đè nhau').toBe(true);
    }
  }
}

test('chưa đăng nhập mở / thì thấy trang giới thiệu, địa chỉ vẫn là /', async ({ page }) => {
  const res = await page.goto('/');
  // Trình duyệt không được giữ bản này để hiện lại sau khi đăng nhập.
  expect(res!.headers()['cache-control']).toContain('no-store');
  expect(new URL(page.url()).pathname).toBe('/');
  await expectWhole(page);
  expect((await page.locator('body').innerText()).toLowerCase()).not.toContain('lịch học');

  await page.getByRole('button', { name: 'Chợ', exact: true }).click();
  await expect(page.getByText('đồ cũ sang tay ngay trong trường.')).toBeVisible();
  await page.getByRole('tab', { name: 'Giảng viên' }).click();
  await expect(page.getByText('Báo một lần, cả lớp nhận')).toBeVisible();
  await expect(page.getByText('Đỡ lỡ hạn nộp')).toHaveCount(0);
});

test('đã đăng nhập: / là bảng tin, /gioi-thieu đưa về /', async ({ page }) => {
  await loginDemo(page);
  for (const path of ['/', '/gioi-thieu']) {
    await page.goto(path);
    await expect(feed(page)).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe('/');
  }
});

test('chưa đăng nhập mở /gioi-thieu cũng về /', async ({ page }) => {
  await page.goto('/gioi-thieu');
  await expect(title(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('chưa đăng nhập mở trang bên trong thì qua /login rồi về đúng trang, kể cả link tới một bài', async ({ page, browser, baseURL }) => {
  await page.goto('/people');
  await expect(page).toHaveURL(/\/login\?next=%2Fpeople$/);

  const other = await browser.newContext({ baseURL });
  const reader = await other.newPage();
  await loginDemo(reader);
  const { items } = (await (await reader.request.get('/api/feed')).json()) as { items: { id: string }[] };
  await other.close();

  await page.goto(`/?post=${items[0].id}`);
  await expect(page).toHaveURL(/\/login\?next=/);
  await logIn(page);
  await expect(page.getByTestId('focused-post')).toBeVisible();
});

test('đăng nhập từ trang giới thiệu, bấm Back, đăng xuất: không lúc nào thấy lại bản cũ của /', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Đăng nhập' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await logIn(page);
  await expect(feed(page)).toBeVisible();
  await expect(title(page)).toHaveCount(0);

  await page.goBack();
  await expect(feed(page)).toBeVisible();
  await expect(title(page)).toHaveCount(0);

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'Xem trang giới thiệu' }).click();
  await expect(title(page)).toBeVisible();
  await page.reload();
  await expect(title(page)).toBeVisible();
});

test('phiên hết hạn nhưng còn cookie cũ: / về /login, từ đó mở được trang giới thiệu', async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'sid', value: 'phien-da-mat', url: baseURL! }]);
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('link', { name: 'Xem trang giới thiệu' }).click();
  await expect(title(page)).toBeVisible();
  // Không bị đẩy đi sau khi trang chạy xong mã.
  await page.waitForLoadState('networkidle');
  await expect(title(page)).toBeVisible();
});

test.describe('tắt JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('vẫn đọc được cả trang và sang được /login', async ({ page }) => {
    await page.goto('/');
    await expectWhole(page);
    await expect(page.getByText('Ôn bài cùng trợ lý của từng môn')).toBeVisible();
    await expect(page.getByText('Đỡ lỡ hạn nộp')).toBeVisible();
    await page.getByRole('link', { name: 'Đăng nhập' }).first().click();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test('link trong trang: tới đúng phần, tiêu đề nằm trong màn hình, Tab đi tiếp từ đó', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [link, heading, next] of [
    ['Xem bên trong', 'Một ngày ở trường', page.getByRole('tab', { name: 'Sinh viên' })],
    ['Sinh viên và giảng viên', 'Bạn là ai trong lớp?', page.getByRole('tab', { name: 'Sinh viên' })],
  ] as const) {
    await page.goto('/');
    await page.getByRole('link', { name: link }).first().click();
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
});

for (const [width, size] of [
  [320, '100%'],
  [375, '100%'],
  [768, '100%'],
  [1024, '100%'],
  [1920, '100%'],
  [375, '200%'],
] as const) {
  test(`rộng ${width}px, chữ ${size}: không tràn ngang, chữ không bị cắt`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.addStyleTag({ content: `html { font-size: ${size} }` });
    await expectWhole(page);
    const button = page.getByRole('link', { name: 'Đăng nhập' }).first();
    expect(await button.evaluate((el) => getComputedStyle(el).fontSize)).toBe(size === '200%' ? '32px' : '16px');
    // Từng dòng chữ phải nằm trong khung cắt gần nhất (phần tử có overflow) hoặc trong màn hình; hàng tab cuộn ngang được thì thôi.
    const spill = await page.evaluate(() => {
      const found: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        let box = node.parentElement!;
        if (!node.textContent!.trim() || !box.checkVisibility() || box.closest('script, style')) continue;
        while (box !== document.body && getComputedStyle(box).overflowX === 'visible') box = box.parentElement!;
        if (getComputedStyle(box).overflowX === 'auto') continue;
        const edge = box === document.body ? document.documentElement.clientWidth : box.getBoundingClientRect().right;
        const range = document.createRange();
        range.selectNodeContents(node);
        if ([...range.getClientRects()].some((r) => r.right > edge + 1)) found.push(node.textContent!);
      }
      return found;
    });
    expect(spill).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}
