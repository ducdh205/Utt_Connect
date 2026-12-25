import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginDemo, readAll, unreadCount } from './helpers';

const LABELS = ['Bảng tin', 'Tin nhắn', 'Lớp học', 'Lịch', 'Chợ', 'Menu'];
const SIDE = ['Bảng tin', 'Tin nhắn', 'Lớp học', 'Hội nhóm', 'Cộng đồng', 'Lịch', 'Chợ', 'Thông báo', 'Cài đặt'];

const sideNav = (page: Page) => page.getByTestId('side-nav');
const quickChat = (page: Page) => page.getByRole('button', { name: /^Đoạn chat/ });
const overlap = async (a: Locator, b: Locator) => {
  const [p, q] = [(await a.boundingBox())!, (await b.boundingBox())!];
  return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
};
/** Tâm của viên lệch tâm của mục bao nhiêu px. */
const offCentre = async (pill: Locator, item: Locator) => {
  const [p, q] = [(await pill.boundingBox())!, (await item.boundingBox())!];
  return Math.abs(p.x + p.width / 2 - q.x - q.width / 2);
};

test.describe('khung giao diện', () => {
  test.beforeEach(async ({ page }) => {
    await loginDemo(page);
  });

  test('375px: thấy thanh dưới 6 mục, không thấy cột trái, TopBar nền thẻ', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    const bottom = page.getByTestId('bottom-nav');
    await expect(bottom).toBeVisible();
    await expect(bottom.getByRole('link')).toHaveCount(6);
    for (const label of LABELS) await expect(bottom.getByRole('link', { name: label })).toBeVisible();
    await expect(page.getByTestId('side-nav')).toBeHidden();
    const bg = await page.getByTestId('topbar').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(255, 255, 255)');
    const fg = await page.getByTestId('topbar').evaluate((el) => getComputedStyle(el).color);
    expect(fg).toBe('rgb(29, 28, 48)');
    const topbarHeight = await page.getByTestId('topbar').evaluate((el) => el.getBoundingClientRect().height);
    expect(topbarHeight).toBe(56);
    const active = bottom.getByRole('link', { name: 'Bảng tin' });
    await expect(active).toHaveAttribute('aria-current', 'page');
    expect(await active.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(38, 34, 98)');
    const pill = page.getByTestId('nav-pill');
    expect(await offCentre(pill, active)).toBeLessThan(2);
    const classes = bottom.getByRole('link', { name: 'Lớp học' });
    await classes.click();
    await expect(page).toHaveURL(/\/classes$/);
    await expect.poll(() => offCentre(pill, classes)).toBeLessThan(2);
  });

  test('375px: Menu có hồ sơ của mình, lối tắt và Đăng xuất', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/');
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
    await expect(page.getByRole('heading', { name: 'Menu' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Xem trang cá nhân của bạn/ })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Cộng đồng' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
  });

  test('máy tính: menu trái đủ mục thay cho thanh trên và thanh dưới, cột phải từ 1280px', async ({ page }) => {
    for (const width of [1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(page.getByTestId('topbar')).toBeHidden();
      await expect(page.getByTestId('bottom-nav')).toBeHidden();
      expect((await sideNav(page).boundingBox())!.width).toBe(248);
      const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
      const items = nav.getByRole('listitem');
      await expect(items).toHaveCount(SIDE.length);
      for (const [i, label] of SIDE.entries()) {
        const role = label === 'Thông báo' ? 'button' : 'link';
        await expect(items.nth(i).getByRole(role, { name: label })).toBeVisible();
      }
      await expect(nav.getByRole('link', { name: 'Bảng tin' })).toHaveAttribute('aria-current', 'page');
      await expect(sideNav(page).getByRole('searchbox', { name: 'Tìm trên UTT Connect' })).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Bên lề' })).toBeVisible({ visible: width >= 1280 });
      expect((await page.locator('main').boundingBox())!.width).toBeLessThanOrEqual(680);
    }
  });

  test('bấm một mục thì mục đó sáng ngay, không chờ trang tới; Ctrl + bấm thì không', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const item = (name: string) => sideNav(page).getByRole('link', { name, exact: true });
    await item('Chợ').click({ modifiers: ['ControlOrMeta'] });
    await expect(item('Bảng tin')).toHaveAttribute('aria-current', 'page');
    await page.route(/[?&]_rsc=/, () => undefined);
    await item('Lịch').click();
    await expect(item('Lịch')).toHaveAttribute('aria-current', 'page');
    await expect(item('Bảng tin')).not.toHaveAttribute('aria-current', 'page');
    const pill = page.getByTestId('side-pill');
    await expect.poll(async () => Math.abs((await pill.boundingBox())!.y - (await item('Lịch').boundingBox())!.y)).toBeLessThan(1);
    await page.unroute(/[?&]_rsc=/);
    await page.goto('/market');
    await item('Lớp học').click();
    await expect(page).toHaveURL(/\/classes$/);
    await page.goBack();
    await expect(item('Chợ')).toHaveAttribute('aria-current', 'page');
  });

  test('trang môn học: menu sáng mục Lớp học, cả thanh dưới lẫn menu trái', async ({ page }) => {
    await page.goto('/courses/khong-co');
    for (const [width, nav] of [[375, 'bottom-nav'], [1280, 'side-nav']] as const) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByTestId(nav).getByRole('link', { name: 'Lớp học' })).toHaveAttribute('aria-current', 'page');
    }
  });

  test('375px: vào trang không có trên thanh dưới thì viên không nằm lại ở "Bảng tin"', async ({ page }) => {
    for (const label of ['Hội nhóm', 'Cộng đồng', 'Cài đặt']) {
      await page.goto('/');
      await expect(page.getByTestId('nav-pill')).toBeVisible();
      await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
      await page.getByRole('main').getByRole('link', { name: label }).click();
      await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
      await expect(page.getByTestId('nav-pill')).toBeHidden();
    }
  });

  test('375px: nút "+" ở Chợ và Cộng đồng đứng yên khi trang đang vào', async ({ page }) => {
    for (const [path, name] of [['/market', 'Đăng tin bán'], ['/community', 'Đăng bài: Bạn học']]) {
      await page.goto('/menu');
      // Ghi chỗ của nút ở từng khung hình, từ lúc nó hiện ra.
      await page.evaluate((label) => {
        const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
        const step = () => {
          const b = [...document.querySelectorAll(`[aria-label="${label}"]`)].map((e) => e.getBoundingClientRect()).find((r) => r.width);
          if (b) seen.push(`${Math.round(b.right)} ${Math.round(b.bottom)}`);
          requestAnimationFrame(step);
        };
        step();
      }, name);
      await page.getByRole('main').locator(`a[href="${path}"]`).click();
      await expect(page.getByRole('button', { name })).toBeVisible();
      await page.waitForTimeout(700);
      const seen = await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)]);
      expect(seen).toEqual([`${375 - 16} ${page.viewportSize()!.height - 80}`]);
    }
  });

  test('màn hình thấp: nút tài khoản luôn thấy, các mục cuộn được tới cuối', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Tài khoản của bạn' })).toBeInViewport({ ratio: 1 });
    await sideNav(page).getByRole('link', { name: 'Cài đặt' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(sideNav(page).getByRole('link', { name: 'Cài đặt' })).toBeInViewport({ ratio: 1 });
  });

  test('1024×600: bảng thông báo nằm trọn trong màn hình, Esc thì đóng và tiêu điểm về nút', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto('/');
    const button = sideNav(page).getByRole('button', { name: 'Thông báo' });
    const panel = page.getByRole('dialog', { name: 'Thông báo' });
    await button.click();
    await expect(panel.getByRole('link', { name: 'Xem tất cả thông báo' })).toBeVisible();
    await expect(panel).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await panel.getByRole('link', { name: 'Xem tất cả thông báo' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(button).toHaveAttribute('aria-current', 'page');
  });

  test('1024px: nút "Đoạn chat" mở cửa sổ chat, hai cửa sổ không đè lên nút hay menu trái; trang Tin nhắn và điện thoại không có nút', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('/');
    const dock = page.getByTestId('chat-dock');
    for (const i of [0, 1]) {
      await quickChat(page).click();
      const panel = page.getByRole('dialog', { name: /^Đoạn chat/ });
      expect(await panel.getByRole('listitem').count()).toBeLessThanOrEqual(12);
      await panel.getByRole('listitem').nth(i).getByRole('button').click();
      await expect(dock.getByRole('region')).toHaveCount(i + 1);
    }
    expect(await overlap(dock, quickChat(page))).toBe(false);
    expect(await overlap(dock, sideNav(page))).toBe(false);
    await quickChat(page).click();
    await page.getByRole('link', { name: 'Xem tất cả trong Tin nhắn' }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(quickChat(page)).toBeHidden();
    await page.setViewportSize({ width: 375, height: 700 });
    await page.goto('/market');
    await expect(page.getByRole('heading', { name: 'Chợ sinh viên' })).toBeVisible();
    await expect(quickChat(page)).toBeHidden();
  });

  test('máy tính: nút đăng bài ở đầu trang Cộng đồng, Chợ không chạm nút "Đoạn chat"; cuộn hết trang thì nút nổi không che gì', async ({ page }) => {
    for (const width of [1024, 1280])
      for (const [path, name, title = name] of [['/community', 'Đăng bài: Bạn học'], ['/market', 'Tạo tin bán', 'Đăng tin bán']]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(path);
        const add = page.getByRole('button', { name });
        await expect(add).toHaveCount(1);
        expect(await overlap(add, quickChat(page))).toBe(false);
        await add.click();
        await expect(page.getByRole('dialog', { name: title })).toBeVisible();
        await page.keyboard.press('Escape');
      }
    for (const path of ['/', '/classes', '/groups', '/community', '/market', '/calendar', '/settings', '/people']) {
      await page.goto(path);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      // Cuộn tới khi hết hẳn, kể cả danh sách tải thêm.
      await expect
        .poll(() =>
          page.evaluate(() => {
            window.scrollTo(0, document.documentElement.scrollHeight);
            document.querySelector('aside[aria-label="Bên lề"]')?.scrollTo(0, 1e5);
            const at = document.querySelector('button[aria-label^="Đoạn chat"]')!.getBoundingClientRect();
            const hit = [...document.querySelectorAll('main :is(a, button, p, h2, h3, input), aside[aria-label="Bên lề"] :is(a, button)')].filter((e) => {
              const r = e.getBoundingClientRect();
              return r.width && r.left < at.right && r.right > at.left && r.top < at.bottom && r.bottom > at.top;
            });
            return hit.map((e) => e.textContent).join('|');
          }),
        )
        .toBe('');
    }
  });

  test('bảng thông tin hội thoại: 1024px không ép khung tin, 1280px không bị cắt; bấm lại thì đóng', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto('/chat');
    await page.getByRole('main').getByRole('link', { name: /^Nhập môn công nghệ phần mềm \(01\)/ }).click();
    const input = page.getByLabel('Nhập tin nhắn');
    const info = page.getByRole('button', { name: 'Thông tin hội thoại' });
    const width = (await input.boundingBox())!.width;
    expect(width).toBeGreaterThan(200);
    await info.click();
    await expect(page.getByTestId('thread-info')).toBeVisible();
    expect((await input.boundingBox())!.width).toBe(width);
    await page.setViewportSize({ width: 1280, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    await info.click();
    await expect(page.getByTestId('thread-info')).toBeHidden();
  });

  for (const [width, height] of [[320, 700], [375, 700], [1280, 800]])
    test(`${width}px, chữ phóng to 200%: logo không chạm nút, nhãn thanh dưới nằm một dòng, không tràn ngang`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width === 1280) {
        await expect(page.getByRole('button', { name: 'Tài khoản của bạn' })).toBeInViewport({ ratio: 1 });
        await sideNav(page).getByRole('link', { name: 'Cài đặt' }).click();
        return expect(page).toHaveURL(/\/settings$/);
      }
      const top = page.getByTestId('topbar');
      expect(await overlap(top.getByText('Connect'), top.getByRole('link', { name: 'Tìm kiếm' }))).toBe(false);
      for (const label of LABELS) {
        const link = page.getByTestId('bottom-nav').getByRole('link', { name: label });
        const fits = await link.evaluate((el) => {
          const text = document.createRange();
          text.selectNode([...el.childNodes].find((n) => n.nodeType === 3 || n.nodeName === 'SPAN')!);
          const [t, b] = [text.getBoundingClientRect(), el.getBoundingClientRect()];
          return text.getClientRects().length === 1 && t.left >= b.left && t.right <= b.right && t.bottom <= b.bottom;
        });
        expect(fits, label).toBe(true);
      }
    });

  test('1280px: menu tài khoản có trang cá nhân và Đăng xuất; tìm kiếm dẫn tới trang Tìm kiếm', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Tài khoản của bạn' }).click();
    await expect(page.getByRole('link', { name: /Xem trang cá nhân của bạn/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeHidden();
    const search = page.getByRole('searchbox', { name: 'Tìm trên UTT Connect' });
    await search.fill('Sinh');
    await search.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=Sinh$/);
    await expect(page.getByRole('searchbox', { name: /Tìm người, bài viết/ })).toHaveValue('Sinh');
    // Dữ liệu demo không có ai tên "Sinh" nhưng có bài viết chứa chữ này (tìm không phân biệt dấu).
    await expect(page.getByTestId('search-posts').getByRole('article').first()).toBeVisible();
  });
});

test('admin ở 1024×600: các mục quản trị nằm cuối menu trái và cuộn tới được; điện thoại có đủ trong Menu', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto('/');
  const items = sideNav(page).getByRole('listitem');
  await expect(items).toHaveCount(SIDE.length + 2);
  for (const [label, url] of [['Kiểm duyệt', /\/moderation$/], ['Quản trị', /\/admin$/], ['Cài đặt', /\/settings$/]] as const) {
    await sideNav(page).getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(url);
  }
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto('/menu');
  for (const label of ['Tìm kiếm', 'Cài đặt', 'Kiểm duyệt', 'Quản trị'])
    await expect(page.getByRole('main').getByRole('link', { name: label, exact: true })).toBeVisible();
});

test('cuộn một chút rồi sang trang khác: trang mới bắt đầu từ đầu trang; Back thì về đúng chỗ cũ', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/market');
  await expect(page.getByTestId('listings').getByTestId('listing').first()).toBeVisible();
  await page.waitForTimeout(500);
  const top = () => page.evaluate(() => Math.round(scrollY));
  for (const y of [10, 40, 71]) {
    await page.evaluate((to) => scrollTo(0, to), y);
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lịch' }).click();
    await expect(page.getByRole('heading', { name: 'Lịch hạn nộp' })).toBeVisible();
    await expect.poll(top, `cuộn ${y}px`).toBe(0);
    await page.goBack();
    await expect(page.getByTestId('listings').getByTestId('listing').first()).toBeVisible();
    await expect.poll(top, `Back sau khi cuộn ${y}px`).toBe(y);
  }
});

test('chọn "Theo thiết bị": máy đổi sáng tối thì trang nào cũng đổi theo ngay; đã chọn "Sáng" thì không', async ({ page }) => {
  const root = page.locator('html');
  const bar = page.locator('meta[name=theme-color]');
  await page.emulateMedia({ colorScheme: 'light' });
  for (const path of ['/login', '/classes']) {
    if (path !== '/login') await loginDemo(page);
    await page.goto(path);
    await expect(root).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(root, path).toHaveAttribute('data-theme', 'dark');
    await expect(bar).toHaveAttribute('content', '#1b1a28');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveAttribute('data-theme', 'light');
  }
  await page.goto('/settings/appearance');
  await page.getByRole('radio', { name: 'Sáng' }).click();
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lịch' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  await expect(root).toHaveAttribute('data-theme', 'light');
});

test('bấm thông báo thì sang trang ngay, việc báo đã đọc chạy phía sau và vẫn tới máy chủ', async ({ page, browser }) => {
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await loginDemo(friend, 'sv37@demo.test');
  await loginDemo(page, 'sv36@demo.test');
  await readAll(page);
  const { id } = (await (await page.request.post('/api/posts', { data: { topic: 'LIFE', body: `Bài chờ thích ${Date.now()}` } })).json()) as { id: string };
  expect((await friend.request.post(`/api/posts/${id}/react`, { data: { kind: 'LIKE' } })).ok()).toBeTruthy();
  await ctx.close();
  const unread = () => unreadCount(page);
  await expect.poll(unread).toBeGreaterThan(0);
  const before = await unread();

  await page.route('**/api/notifications/*/read', async (r) => {
    await new Promise((ok) => setTimeout(ok, 2000));
    await r.continue();
  });
  await page.goto('/notifications');
  await page.locator('[data-testid=notification-item][data-read=false]').first().click();
  await expect(page).toHaveURL(/\?post=/, { timeout: 1200 });
  await expect.poll(unread).toBe(before - 1);
  const badge = page.getByTestId('bell-badge');
  if (before === 1) await expect(badge).toHaveCount(0);
  else await expect(badge).toHaveText(String(before - 1));
});

test('tìm một chuỗi dài liền chữ: câu "không thấy" ngắt dòng, trang 375px không tràn ngang', async ({ page }) => {
  await loginDemo(page);
  await page.setViewportSize({ width: 375, height: 800 });
  const word = 'z'.repeat(120);
  await page.goto(`/search?q=${word}`);
  await expect(page.getByRole('main').getByText(word)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const [name, size, root] of [
  ['Thường', 'normal', ''],
  ['Rất lớn', 'xlarge', ''],
  ['trình duyệt 200%', 'normal', '200%'],
])
  test(`cỡ chữ ${name}: số chưa đọc đọc được mà vẫn nhận ra biểu tượng, không đè lên chữ và mục kế bên`, async ({ page }) => {
    await loginDemo(page);
    await page.addInitScript((s) => localStorage.setItem('utt-font-size', s), size);
    await page.route('**/api/notifications?**', (r) => r.fulfill({ json: { items: [], nextCursor: null, unreadCount: 120 } }));
    await page.route('**/api/conversations?**', async (r) => {
      const [first] = ((await (await r.fetch()).json()) as { items: object[] }).items;
      await r.fulfill({ json: { items: Array.from({ length: 120 }, (_, n) => ({ ...first, id: `gia-${n}`, unreadCount: 1 })) } });
    });
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/settings');
      if (root) await page.addStyleTag({ content: `html { font-size: ${root} !important }` });
      const buttons =
        width === 1280
          ? [page.getByRole('button', { name: 'Đoạn chat, 120 chưa đọc' })]
          : [
              page.getByTestId('topbar').getByRole('link', { name: 'Thông báo, 120 chưa đọc' }),
              page.getByTestId('bottom-nav').getByRole('link', { name: 'Tin nhắn, 120 chưa đọc' }),
            ];
      for (const button of buttons) {
        const got = await button.evaluate((el) => {
          const badge = [...el.children].find((c) => /^(\d+|99\+)$/.test(c.textContent!) && getComputedStyle(c).position === 'absolute')!;
          const b = badge.getBoundingClientRect();
          const common = (r: DOMRect) =>
            Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)) *
            Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top));
          const icon = el.querySelector('svg')!.getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(badge);
          const digits = text.getBoundingClientRect();
          const others = [...document.querySelectorAll('[data-testid=bottom-nav] svg, [data-testid=topbar] svg')].filter((s) => !el.contains(s));
          const label = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
          if (label) text.selectNode(label);
          return {
            covered: common(icon) / (icon.width * icon.height),
            onLabel: label ? common(text.getBoundingClientRect()) : 0,
            onOthers: others.reduce((sum, s) => sum + common(s.getBoundingClientRect()), 0),
            font: parseFloat(getComputedStyle(badge).fontSize),
            spill: digits.width - b.width,
            left: b.left,
            right: innerWidth - b.right,
            top: b.top,
          };
        });
        const where = `${width}px ${JSON.stringify(got)}`;
        expect(got.covered, where).toBeLessThan(0.2);
        expect(got.onLabel, where).toBe(0);
        expect(got.onOthers, where).toBe(0);
        expect(got.font, where).toBeGreaterThanOrEqual(12);
        expect(got.spill, where).toBeLessThan(0);
        expect(Math.min(got.left, got.right, got.top), where).toBeGreaterThanOrEqual(0);
      }
    }
  });
