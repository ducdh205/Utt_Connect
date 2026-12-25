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

const block = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Chỗ đứng của chín khối, dưới dạng transform đang áp. */
const places = (page: Page) =>
  page.getByRole('group', { name: 'Chín tính năng' }).locator('button').evaluateAll((l) => l.map((b) => b.style.transform).join('|'));
async function settled(page: Page) {
  let last = '';
  await expect.poll(async () => { const now = await places(page); const same = now !== '' && now === last; last = now; return same; }, { intervals: [500], timeout: 15_000 }).toBe(true);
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
    await expect(block(page, name)).toBeVisible();
    boxes.push((await block(page, name).boundingBox())!);
  }
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      // Khối gần tròn và có thể đang nghiêng nên so khoảng cách hai tâm.
      const gap = Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
      const size = await block(page, 'Chợ').evaluate((el) => (el as HTMLElement).offsetWidth);
      expect(gap, 'hai khối không đè nhau').toBeGreaterThan(size - 3);
    }
  }
}

test('chưa đăng nhập mở / thì thấy trang giới thiệu, địa chỉ vẫn là /', async ({ page }) => {
  const res = await page.goto('/');
  // Trình duyệt không được giữ bản này để hiện lại sau khi đăng nhập.
  expect(res!.headers()['cache-control']).toContain('no-store');
  expect(new URL(page.url()).pathname).toBe('/');
  await settled(page);
  await expectWhole(page);
  expect((await page.locator('body').innerText()).toLowerCase()).not.toContain('lịch học');

  await block(page, 'Chợ').click();
  await expect(page.getByText('đồ cũ sang tay ngay trong trường.')).toBeVisible();
  await expect(block(page, 'Chợ')).toHaveAttribute('aria-pressed', 'true');
  await expect(block(page, 'Lịch')).toHaveAttribute('aria-pressed', 'false');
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
  await expect(page).toHaveURL(/\/login\?error=ended$/);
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
  [320, '200%'],
  [375, '200%'],
] as const) {
  test(`rộng ${width}px, chữ ${size}: không tràn ngang, chữ không bị cắt`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.addStyleTag({ content: `html { font-size: ${size} }` });
    // Khối xếp lại một lúc sau khi cỡ chữ đổi.
    await page.waitForTimeout(300);
    await settled(page);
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
    const hidden = await page.locator('#ngay').evaluate((section) => {
      const seen = (el: Element) => el.checkVisibility({ visibilityProperty: true });
      const suns = [...section.querySelectorAll('[data-sun]')].filter(seen).map((el) => el.getBoundingClientRect());
      return [...section.querySelectorAll('.tabular-nums')].filter(seen).filter((el) => {
        const c = el.getBoundingClientRect();
        return suns.some((s) => s.left < c.right && s.right > c.left && s.top < c.bottom && s.bottom > c.top);
      }).length;
    });
    expect(hidden, 'giờ nằm đè lên mặt trời').toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('khối rơi từ trên xuống rồi đứng yên hẳn; bấm thì nảy lên; khuất màn hình thì ngừng', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => places(page)).not.toBe('');
  const falling = await places(page);
  await settled(page);
  const rest = await places(page);
  expect(rest).not.toBe(falling);
  await page.waitForTimeout(1500);
  expect(await places(page)).toBe(rest);

  await block(page, 'Chợ').click();
  await expect.poll(() => places(page)).not.toBe(rest);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(200);
  const hidden = await places(page);
  await page.waitForTimeout(500);
  expect(await places(page)).toBe(hidden);
});

test('giảm chuyển động: khối, tiêu đề và chấm cam đứng sẵn vị trí cuối, bấm vẫn đổi lời giới thiệu', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  expect(await places(page)).toBe('||||||||');
  await expectWhole(page);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState !== 'finished').length)).toBe(0);
  await block(page, 'Lịch').click();
  await expect(page.getByText('hạn nộp và lịch thi của mọi lớp bạn học ở một chỗ.')).toBeVisible();
});

test('chuột kéo được khối, thả ra không tính là bấm', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await settled(page);
  const before = (await block(page, 'Lớp học').boundingBox())!;
  const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 250, { steps: 10 });
  await expect.poll(async () => (await block(page, 'Lớp học').boundingBox())!.y).toBeLessThan(before.y - 200);
  await page.mouse.up();
  await settled(page);
  expect((await block(page, 'Lớp học').boundingBox())!.y).toBeGreaterThan(before.y - 200);
  await expect(page.getByText('Chạm vào từng khối')).toBeVisible();
});

test('thu cửa sổ còn một nửa: khối xếp lại, không khối nào đè khối nào', async ({ page }) => {
  test.setTimeout(90_000);
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await settled(page);
    await page.setViewportSize({ width: width / 2, height });
    await page.waitForTimeout(500);
    await settled(page);
    await expectWhole(page);
  }
});

test('giữ yên khối trên cao rồi thả: lần nào cũng rơi xuống', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.install({ time: 0 });
  await page.goto('/');
  await expect.poll(() => places(page)).not.toBe('');
  // Tự chạy đồng hồ để thả đúng từng khung hình một, vì phép kiểm "đã yên" chỉ chạy mỗi 30 khung.
  await page.clock.pauseAt(60_000);
  await page.clock.runFor(8000);
  for (let i = 0; i < 30; i++) {
    const { x, y, width, height } = (await block(page, 'Lớp học').boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2, 300);
    await page.clock.runFor(1600 + i * 16);
    await page.mouse.up();
    await page.clock.runFor(1600);
    const now = (await block(page, 'Lớp học').boundingBox())!;
    expect(now.y + now.height / 2, `lần ${i + 1}`).toBeGreaterThan(350);
  }
});

test('375px: ngón tay vuốt bắt đầu trên khối thì trang vẫn cuộn', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  const box = (await block(page, 'Lớp học').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', up = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2, y: box.y + box.height / 2 - up }],
    });
  await touch('touchStart');
  for (let up = 20; up <= 300; up += 20) await touch('touchMove', up);
  await touch('touchEnd');
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(150);
});

test('khối đang rơi không chặn nút; 375×667 bấm khối dưới cùng thì vẫn thấy lời giới thiệu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  const cta = page.getByRole('link', { name: 'Xem bên trong' });
  await expect.poll(() => places(page)).not.toBe('');
  const { x, y, width, height } = (await cta.boundingBox())!;
  for (let i = 0; i < 12; i++) {
    const top = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('a')?.textContent, [x + width / 2, y + height / 2]);
    expect(top).toBe('Xem bên trong');
    await page.waitForTimeout(100);
  }
  await settled(page);
  const lowest = (await Promise.all(FEATURES.map(async (name) => ({ name, y: (await block(page, name).boundingBox())!.y })))).sort((a, b) => b.y - a.y)[0];
  await block(page, lowest.name).click();
  await expect(page.locator('header [aria-live=polite]')).toContainText(`${lowest.name}:`);
  await expect(page.locator('header [aria-live=polite]')).toBeInViewport({ ratio: 1 });
});

test('bàn phím: Tab đi qua chín khối đúng thứ tự, thấy viền, Enter đổi lời giới thiệu', async ({ page }) => {
  await page.goto('/');
  await settled(page);
  await page.getByRole('link', { name: 'Xem bên trong' }).focus();
  for (const name of FEATURES) {
    await page.keyboard.press('Tab');
    await expect(block(page, name)).toBeFocused();
    expect(await block(page, name).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
    // Nằm trên khối bên cạnh để viền không bị che.
    await expect(block(page, name)).toHaveCSS('z-index', '1');
  }
  await page.keyboard.press('Enter');
  await expect(page.locator('header [aria-live=polite]')).toContainText('Hội nhóm: tìm người cùng sở thích');
});

test('xoay ngang 667×375: khối xếp lại trong màn hình, đọc được trọn chữ từng mốc', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await settled(page);
  await page.setViewportSize({ width: 667, height: 375 });
  await page.waitForTimeout(300);
  await settled(page);
  await expectWhole(page);
  for (const name of FEATURES) {
    const box = (await block(page, name).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-3);
    expect(box.x + box.width).toBeLessThanOrEqual(670);
  }
  for (const article of await page.locator('#ngay article').all()) {
    const text = article.locator('h3 + p');
    await text.evaluate((el) => el.parentElement!.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect(text).toBeInViewport({ ratio: 1 });
    expect(await text.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + 20, r.top + 5)); })).toBe(true);
  }
});

/** Màu nền đang thấy phía sau một phần tử: chồng mọi lớp trời theo độ mờ của nó. */
const contrast = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const nums = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    let bg = nums(getComputedStyle(document.body).backgroundColor).slice(0, 3);
    for (const layer of document.querySelectorAll<HTMLElement>('#ngay [data-sky]')) {
      const r = layer.getBoundingClientRect();
      const t = el.getBoundingClientRect();
      if (!r.width || t.left < r.left - 1 || t.right > r.right + 1 || t.bottom < r.top || t.top > r.bottom) continue;
      const a = Number(getComputedStyle(layer).opacity);
      bg = bg.map((v, i) => v * (1 - a) + nums(getComputedStyle(layer).backgroundColor)[i] * a);
    }
    const lum = (c: number[]) =>
      c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const [a, b] = [lum(nums(getComputedStyle(el).color)), lum(bg)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });

for (const theme of ['light', 'dark'])
  for (const [width, height] of [
    [375, 667],
    [1280, 800],
  ])
    test(`một ngày ${width}px ${theme}: giờ và trời khớp mốc đang đọc cả khi nhảy tới cuối rồi cuộn ngược, chữ rõ`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('utt-theme', t), theme);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const clock = page.getByTestId('day-clock');
      await expect(clock).toHaveText('07:00');
      /** Phần đã vào màn hình mà vẫn mờ. */
      const faint = () =>
        page.locator('.rise').evaluateAll((all) =>
          all
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= 49 && getComputedStyle(el).opacity !== '1';
            })
            .map((el) => el.textContent),
        );
      await page.keyboard.press('End');
      await expect(clock).toHaveText('21:00');
      expect(await faint()).toEqual([]);
      for (const i of [4, 3, 2, 1, 0, 2]) {
        const text = page.locator('#ngay article').nth(i).locator('h3 + p');
        await text.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
        await page.mouse.wheel(0, 60);
        await expect(text).toBeInViewport({ ratio: 1 });
        await expect(clock).toHaveText(['07:00', '10:15', '12:00', '16:30', '21:00'][i]);
        await expect(page.locator(`#ngay [data-sky="${i}"]`).filter({ visible: true }).first()).toHaveCSS('opacity', '1');
        await page.waitForTimeout(800);
        expect(await faint()).toEqual([]);
        for (const part of ['p:first-child', 'h3', 'h3 + p']) {
          expect(await contrast(page, `#ngay article:nth-of-type(${i + 1}) > div > ${part}`), `mốc ${i} ${part}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(await contrast(page, '[data-testid=day-clock]'), `giờ ở mốc ${i}`).toBeGreaterThanOrEqual(4.5);
      }
    });

test('trời sáng sang tối và ngược lại: chữ đổi màu dứt khoát lúc trời đổi được nửa chừng', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('utt-theme', 'light'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.getByTestId('day-clock')).toHaveText('07:00');
  const go = async (i: number) => {
    await page.locator('#ngay article').nth(i).locator('h3 + p').evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await page.mouse.wheel(0, 60);
  };
  await go(3);
  await expect(page.getByTestId('day-clock')).toHaveText('16:30');
  await page.waitForTimeout(1200);
  for (const [to, time] of [[4, '21:00'], [3, '16:30']] as const) {
    // Màu của từng dòng chữ và độ hiện của trời tối ở từng khung hình.
    await page.evaluate(() => {
      const log: { night: number; colors: string[] }[] = ((window as unknown as { log: unknown }).log = []);
      const parts = [...document.querySelectorAll('#ngay article:nth-of-type(4) > div:first-child > *, #ngay h2')];
      const sky = document.querySelector('#ngay > div [data-sky="4"]')!;
      const step = () => {
        log.push({ night: Number(getComputedStyle(sky).opacity), colors: parts.map((e) => getComputedStyle(e).color) });
        requestAnimationFrame(step);
      };
      step();
    });
    await go(to);
    await expect(page.getByTestId('day-clock')).toHaveText(time);
    await page.waitForTimeout(1200);
    const log = await page.evaluate(() => (window as unknown as { log: { night: number; colors: string[] }[] }).log);
    for (const part of log[0].colors.keys()) {
      const flips = log.filter((f, i) => i && f.colors[part] !== log[i - 1].colors[part]);
      expect(flips, `${time}, dòng ${part}`).toHaveLength(1);
      expect(flips[0].night).toBeGreaterThan(0.25);
      expect(flips[0].night).toBeLessThan(0.75);
    }
  }
});

test('chuyển sang cảnh đổi màu trời không làm trang xô lệch', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shift: number };
    w.shift = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.shift += (e as unknown as { value: number }).value))).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  await expect(page.getByTestId('day-clock')).toBeAttached();
  await settled(page);
  await page.evaluate(() => document.querySelector('#ai')!.scrollIntoView({ behavior: 'instant' }));
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.01);
});
