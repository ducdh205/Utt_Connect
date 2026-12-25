import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

/** Phần tử đang có tiêu điểm: nhìn thấy trên màn hình và có viền, của chính nó hoặc của khung bao ô nhập. */
async function expectRing(page: Page) {
  // Trang đang cuộn tới chỗ tiêu điểm thì chờ cuộn xong.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const what = `${el.tagName} "${(el.getAttribute('aria-label') ?? el.innerText).slice(0, 40)}"`;
        const ring = (e: Element | null) => {
          if (!e) return false;
          const s = getComputedStyle(e);
          return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || /0px 0px 0px [2-9]px/.test(s.boxShadow);
        };
        // Hết trang thì Tab ra thanh của trình duyệt rồi mới vòng lại.
        if (el === document.body) return '';
        if (!ring(el) && !ring(el.closest('label')) && !ring(el.parentElement)) return `${what} không có viền`;
        const box = el.getBoundingClientRect();
        const x = Math.min(Math.max(box.x + box.width / 2, 1), innerWidth - 1);
        const y = box.y + box.height / 2;
        const top = document.elementFromPoint(x, y);
        return top && (el.contains(top) || top.contains(el)) ? '' : `${what} bị che hoặc ngoài màn hình`;
      }),
    )
    .toBe('');
}

/** Bấm Tab tới khi `target` có tiêu điểm; dừng ở đâu cũng phải thấy viền. */
async function tabTo(page: Page, target: Locator, key = 'Tab') {
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press(key);
    await expectRing(page);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('Tab mãi không tới nơi cần tới.');
}

test.use({ isMobile: false, hasTouch: false });

for (const width of [375, 1280]) {
  test(`${width}px: từ trang giới thiệu vào tới bảng tin chỉ bằng bàn phím`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Đi hết trang giới thiệu, tới tận nút ở cuối.
    const enter = page.getByRole('link', { name: 'Đăng nhập' }).last();
    await tabTo(page, enter);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/login$/);
    await tabTo(page, page.getByLabel('Email'));
    await page.keyboard.type('sv1@demo.test');
    await tabTo(page, page.getByLabel('Mã truy cập'));
    await page.keyboard.type(process.env.DEMO_PASSCODE ?? 'demo-passcode');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Bảng tin' })).toBeAttached();
  });
}

test('menu trái và bảng thông báo: Tab tới, Enter mở, Esc đóng và về đúng nút', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginDemo(page);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const nav = page.getByTestId('side-nav');
  const bell = nav.getByRole('button', { name: /^Thông báo/ });
  await tabTo(page, bell);
  await page.keyboard.press('Enter');
  const all = nav.getByRole('link', { name: 'Xem tất cả thông báo' });
  await expect(all).toBeVisible();
  await tabTo(page, all);
  await page.keyboard.press('Escape');
  await expect(all).toHaveCount(0);
  await expect(bell).toBeFocused();
  await expectRing(page);

  await tabTo(page, nav.getByRole('link', { name: 'Hội nhóm' }), 'Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/groups$/);
});

for (const width of [375, 1280]) {
  test(`${width}px: hộp thoại Tạo nhóm mở, điền, đóng chỉ bằng bàn phím`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginDemo(page);
    await page.goto('/groups');
    await page.waitForLoadState('networkidle');
    const create = page.getByRole('button', { name: 'Tạo nhóm' }).first();
    await tabTo(page, create);
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    // Tab đi hết hộp thoại rồi vòng lại, không lọt ra trang phía sau.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement) || document.activeElement === document.body)).toBe(true);
      await expectRing(page);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(create).toBeFocused();
    await expectRing(page);
  });
}

for (const size of ['normal', 'xlarge'])
  test(`375px, cỡ chữ ${size}: Tab và Shift+Tab tới đâu cũng không nằm khuất sau thanh trên, thanh dưới`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await loginDemo(page);
    await page.addInitScript((s) => localStorage.setItem('utt-font-size', s), size);
    const items = [0, 1, 2, 3, 4].map((n) => ({
      id: String(n),
      name: 'Chrome trên Windows',
      createdAt: '2026-12-01T01:00:00.000Z',
      lastSeenAt: '2026-12-01T01:00:00.000Z',
      current: n === 0,
    }));
    await page.route('**/api/me/devices', (r) => r.fulfill({ json: { items } }));
    /** '' là thấy trọn, null là tiêu điểm không ở trong nội dung trang. */
    const hidden = () =>
      page.evaluate(() => {
        const el = document.activeElement!;
        if (!el.closest('main')) return null;
        const edge = (id: string) => document.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const covered = Math.max(edge('topbar').bottom - box.top, box.bottom - edge('bottom-nav').top);
        return covered <= 0 ? '' : `${el.getAttribute('aria-label') ?? el.textContent?.slice(0, 40)} khuất ${covered}px`;
      });
    for (const path of ['/settings/notifications', '/settings/devices']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      for (const key of ['Tab', 'Shift+Tab']) {
        let seen = 0;
        for (let i = 0; i < 150; i++) {
          await page.keyboard.press(key);
          if ((await hidden()) === null) {
            if (seen) break;
            continue;
          }
          seen++;
          await expect.poll(hidden, `${path}, ${key}`).toBe('');
        }
        expect(seen).toBeGreaterThan(4);
      }
    }
  });
