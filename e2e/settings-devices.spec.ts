import { expect, test, type Browser, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const ME = 'sv40@demo.test';
const T = '2026-12-01T01:00:00.000Z';
const ENDED = 'Máy này đã được đăng xuất. Hãy đăng nhập lại.';
const OTHERS = 'Đăng xuất mọi máy khác';

const rows = (page: Page) => page.getByTestId('device');
const other = (page: Page) => rows(page).filter({ hasNotText: 'Máy này' });
const asking = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });

/** Đăng nhập ở `page` và ở `n` máy nữa, bỏ hết các phiên còn sót từ lần chạy trước. */
async function devices(page: Page, browser: Browser, n = 1): Promise<Page[]> {
  await loginDemo(page, ME);
  expect((await page.request.post('/api/me/devices/logout-others')).ok()).toBeTruthy();
  const pages: Page[] = [];
  for (let i = 0; i < n; i++) {
    const ctx = await browser.newContext({ baseURL: new URL(test.info().project.use.baseURL!).origin });
    pages.push(await ctx.newPage());
    await loginDemo(pages[i], ME);
  }
  return pages;
}

test.use({ isMobile: false, hasTouch: false });

for (const width of [375, 1280])
  test.describe(`Thiết bị đăng nhập ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('hai máy: Máy này đứng đầu, đăng xuất máy kia thì máy kia tự rời trang và được giải thích', async ({
      page,
      browser,
    }) => {
      const [far] = await devices(page, browser);
      const connected = far.waitForEvent('websocket');
      await far.goto('/classes');
      await connected;
      await far.getByRole('link', { name: 'Bảng tin' }).first().click();
      await expect(far).toHaveURL(/\/$/);
      await far.waitForLoadState('networkidle');

      await page.goto('/settings');
      await page
        .getByRole('navigation', { name: 'Các mục cài đặt' })
        .getByRole('link', { name: 'Thiết bị đăng nhập' })
        .filter({ hasText: '2 máy đang đăng nhập' })
        .click();
      await expect(rows(page)).toHaveCount(2);
      await expect(rows(page).first()).toContainText('Máy này');
      await expect(rows(page).first().getByRole('button')).toHaveCount(0);
      const name = await other(page).getByRole('heading').innerText();
      expect(name).toContain('Chrome trên');
      await expect(other(page)).toContainText(/Đăng nhập: \d\d:\d\d \d\d\/\d\d\/\d{4}/);
      await expect(other(page)).toContainText(/Dùng gần nhất: (vừa xong|\d+ phút trước)/);

      const button = other(page).getByRole('button', { name: `Đăng xuất ${name}` });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await button.click();
      const dialog = asking(page, `Đăng xuất ${name}?`);
      await expect(dialog).toContainText(/Đăng nhập: \d\d:\d\d [\d/]{10}\. Dùng gần nhất: (vừa xong|\d+ phút trước)\./);
      await expect(dialog).toContainText('Máy đó sẽ thôi nhận thông báo, đăng nhập lại thì phải bật lại.');
      await dialog.getByRole('button', { name: 'Hủy' }).click();
      await expect(button).toBeFocused();
      await expect(rows(page)).toHaveCount(2);

      await button.click();
      await dialog.getByRole('button', { name: 'Đăng xuất' }).click();
      await expect(rows(page)).toHaveCount(1);
      await expect(dialog).toBeHidden();
      await expect(far.getByText(ENDED)).toBeVisible();
      await expect(far).toHaveURL(/\/login\?/);
      await far.route('**/api/**', () => undefined);
      await far.goBack();
      await expect(far.getByLabel('Email').or(far.getByText('Đang tải cách đăng nhập'))).toBeVisible();
      await expect(far.getByTestId('bottom-nav')).toHaveCount(0);
      await expect(far.getByTestId('post')).toHaveCount(0);
      expect((await page.request.get('/api/me')).status()).toBe(200);
      await far.context().close();
    });

    test('máy kia đã tự thoát mà danh sách còn cũ: dòng đó biến mất, không báo lỗi', async ({ page, browser }) => {
      const [far] = await devices(page, browser);
      await page.goto('/settings/devices');
      await expect(rows(page)).toHaveCount(2);
      expect((await far.request.post('/api/auth/logout')).ok()).toBeTruthy();
      await other(page).getByRole('button').click();
      await asking(page, /^Đăng xuất /)
        .getByRole('button', { name: 'Đăng xuất' })
        .click();
      await expect(rows(page)).toHaveCount(1);
      await expect(asking(page, /^Đăng xuất /)).toHaveCount(0);
      await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
      await far.context().close();
    });

    test('đăng xuất mọi máy khác: hỏi đúng số máy, Hủy thì giữ nguyên; còn một máy thì không có nút', async ({
      page,
      browser,
    }) => {
      const far = await devices(page, browser, 2);
      await page.goto('/settings/devices');
      await expect(rows(page)).toHaveCount(3);
      const all = page.getByRole('button', { name: OTHERS });
      await all.click();
      const dialog = asking(page, 'Đăng xuất 2 máy khác?');
      await expect(dialog).toContainText(
        'Máy này vẫn giữ đăng nhập. Các máy kia sẽ thôi nhận thông báo, đăng nhập lại thì phải bật lại.',
      );
      await dialog.getByRole('button', { name: 'Hủy' }).click();
      await expect(all).toBeFocused();
      expect((await far[0].request.get('/api/me')).status()).toBe(200);

      await all.click();
      await dialog.getByRole('button', { name: 'Đăng xuất' }).click();
      await expect(rows(page)).toHaveCount(1);
      await expect(all).toHaveCount(0);
      for (const p of far) {
        expect((await p.request.get('/api/me')).status()).toBe(401);
        await p.context().close();
      }
      expect((await page.request.get('/api/me')).status()).toBe(200);
    });

    test('mất mạng: báo trong hộp, dòng vẫn còn, có mạng lại thì làm được', async ({ page, browser, context }) => {
      const [far] = await devices(page, browser);
      await page.goto('/settings/devices');
      await expect(rows(page)).toHaveCount(2);
      for (const [button, title] of [
        [other(page).getByRole('button'), /^Đăng xuất .+ trên /],
        [page.getByRole('button', { name: OTHERS }), /^Đăng xuất 1 máy khác/],
      ] as const) {
        await button.click();
        const dialog = asking(page, title);
        await context.setOffline(true);
        await dialog.getByRole('button', { name: 'Đăng xuất' }).click();
        await expect(dialog.getByRole('alert')).toContainText('Không kết nối được máy chủ');
        await expect(rows(page)).toHaveCount(2);
        await context.setOffline(false);
        await dialog.getByRole('button', { name: 'Hủy' }).click();
        await expect(dialog).toBeHidden();
      }
      expect((await far.request.get('/api/me')).status()).toBe(200);
      await other(page).getByRole('button').click();
      await asking(page, /^Đăng xuất /)
        .getByRole('button', { name: 'Đăng xuất' })
        .click();
      await expect(rows(page)).toHaveCount(1);
      await far.context().close();
    });

    test('hai máy trùng tên: hộp hỏi ghi ngày đăng nhập để phân biệt; chỉ dùng bàn phím, xong thì tiêu điểm sang máy kế bên', async ({
      page,
    }) => {
      await loginDemo(page, ME);
      const twin = (id: string, createdAt: string) => ({
        id,
        name: 'Chrome trên Windows',
        createdAt,
        lastSeenAt: createdAt,
        current: false,
      });
      let items = [
        { ...twin('nay', T), current: true },
        twin('mot', '2026-12-02T01:00:00.000Z'),
        twin('hai', '2026-12-03T01:00:00.000Z'),
      ];
      await page.route('**/api/me/devices', (r) => r.fulfill({ json: { items } }));
      await page.route('**/api/me/devices/mot', (r) => {
        items = items.filter((d) => d.id !== 'mot');
        return r.fulfill({ json: { ok: true } });
      });
      await page.goto('/settings/devices');
      await expect(
        page.getByText(
          'Thấy máy lạ? Đăng xuất máy đó, rồi đổi mật khẩu tài khoản Google hoặc Microsoft bạn dùng để đăng nhập.',
        ),
      ).toBeVisible();
      await page
        .getByRole('button', { name: 'Đăng xuất Chrome trên Windows. Đăng nhập: 08:00 02/12/2026', exact: true })
        .focus();
      await page.keyboard.press('Enter');
      const dialog = asking(page, 'Đăng xuất Chrome trên Windows?');
      await expect(dialog).toContainText('Đăng nhập: 08:00 02/12/2026. Dùng gần nhất: ');
      await expect(dialog.getByRole('button', { name: 'Hủy' })).toBeFocused();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(rows(page)).toHaveCount(2);
      await expect(dialog).toHaveCount(0);
      await expect(rows(page).last()).toContainText('03/12/2026');
      await expect(rows(page).last()).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(rows(page).last().getByRole('button')).toBeFocused();
    });

    test('phiên cũ chưa rõ tên và ngày: ghi "Chưa rõ", vẫn đăng xuất được', async ({ page }) => {
      await loginDemo(page, ME);
      const old = { id: 'cu', name: 'Máy chưa rõ tên', createdAt: null, lastSeenAt: null, current: false };
      let items = [{ id: 'nay', name: 'Chrome trên Windows', createdAt: T, lastSeenAt: T, current: true }, old];
      await page.route('**/api/me/devices', (r) => r.fulfill({ json: { items } }));
      await page.route('**/api/me/devices/cu', (r) => {
        items = items.filter((d) => d.current);
        return r.fulfill({ json: { ok: true } });
      });
      await page.goto('/settings/devices');
      await expect(other(page)).toContainText('Đăng nhập: Chưa rõ');
      await expect(other(page)).toContainText('Dùng gần nhất: Chưa rõ');
      await other(page).getByRole('button', { name: 'Đăng xuất Máy chưa rõ tên' }).click();
      await asking(page, 'Đăng xuất Máy chưa rõ tên?').getByRole('button', { name: 'Đăng xuất' }).click();
      await expect(rows(page)).toHaveCount(1);
    });

    test('đăng xuất từ xa mà thẻ khác của máy kia vừa đăng nhập lại: không bị đẩy ra', async ({ page, browser }) => {
      const [far] = await devices(page, browser);
      const connected = far.waitForEvent('websocket');
      await far.goto('/people');
      await connected;
      await far.waitForLoadState('networkidle');
      // Đăng nhập lại đổi phiên trong cookie, phiên cũ mất cùng lúc.
      expect(
        (
          await far.request.post('/api/auth/demo', {
            data: { email: ME, passcode: process.env.DEMO_PASSCODE ?? 'demo-passcode' },
          })
        ).ok(),
      ).toBeTruthy();
      await far.waitForTimeout(2000);
      await expect(far).toHaveURL(/\/people$/);
      await page.goto('/settings/devices');
      await expect(rows(page)).toHaveCount(2);
      await other(page).getByRole('button').click();
      await asking(page, /^Đăng xuất /)
        .getByRole('button', { name: 'Đăng xuất' })
        .click();
      await expect(far.getByText(ENDED)).toBeVisible();
      await expect(far).toHaveURL(/next=%2Fpeople/);
      await far.context().close();
    });
  });
