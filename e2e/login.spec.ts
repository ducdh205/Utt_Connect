import { expect, test, type Page } from '@playwright/test';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({ path: resolve(__dirname, '../.env'), quiet: true });
const PASSCODE = process.env.DEMO_PASSCODE ?? 'demo-passcode';

  test('?next= dạng /<tab>/evil.com không chuyển ra trang ngoài sau khi đăng nhập', async ({ page }) => {
    await page.goto('/login?next=' + encodeURIComponent('/\t/evil.com'));
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(new URL(page.url()).hostname).not.toBe('evil.com');
  });

async function submitLogin(page: Page, email: string, passcode: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mã truy cập').fill(passcode);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
}

test.describe('đăng nhập', () => {
  test('trang /login có ô email, mã truy cập và dòng cảnh báo', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Mã truy cập')).toBeVisible();
    await expect(page.getByText('Bản dùng thử: dữ liệu sẽ bị xóa, đừng nhập thông tin cá nhân thật.')).toBeVisible();
    const button = page.getByRole('button', { name: 'Đăng nhập' });
    expect(await button.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(247, 148, 33)');
    expect(await button.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(38, 34, 98)');
  });

  test('sv1 đăng nhập bằng mã truy cập rồi vào /', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Bảng tin' })).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 'sid')).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  });

  test('sai mã thì thấy thông báo lỗi tiếng Việt và vẫn ở /login', async ({ page }) => {
    await submitLogin(page, 'sv2@demo.test', 'ma-sai');
    await expect(page.locator('p[role=alert]')).toHaveText('Email hoặc mã truy cập không đúng.');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('trang cá nhân: đổi cài đặt, xem hồ sơ, đăng xuất', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/settings');
    await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('CLASSMATES');
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu cài đặt.');
    await page.reload();
    await expect(page.getByLabel('Ai được nhắn tin cho bạn')).toHaveValue('CLASSMATES');
    await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('EVERYONE');
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
    await expect(page.getByRole('status')).toHaveText('Đã lưu cài đặt.');

    const me = (await (await page.request.get('/api/me')).json()) as { id: string };
    await page.goto(`/u/${me.id}`);
    await expect(page.getByText('Sinh viên', { exact: true })).toBeVisible();

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.request.get('/api/me')).status()).toBe(401);
  });

  test('phiên đã mất (cookie sid cũ, ví dụ sau demo:reset) → tự về /login?next=..., đăng nhập lại thì quay về đúng trang', async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: 'sid', value: 'phien-da-mat', url: baseURL ?? 'http://localhost:8080' }]);
    await page.goto('/people');
    await expect(page).toHaveURL(/\/login\?next=%2Fpeople$/);
    await expect.poll(async () => (await page.context().cookies()).find((c) => c.name === 'sid')).toBeUndefined();
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/people$/);
  });
});

/** Lớp cam loang ra khi đăng nhập xong. */
const bloom = (page: Page) => page.getByTestId('bloom');
/** Mã của trang mới (không phải API) đi qua đây. */
const NEXT_PAGE = /[?&]_rsc=/;
const inside = (page: Page) => page.getByRole('heading', { name: 'Bảng tin' });

test.describe('trang đăng nhập mới', () => {
  test('đang gửi: nút đổi chữ mà không đổi cỡ, nhấn Enter hai lần chỉ gửi một yêu cầu; đăng nhập đúng thì bảng tin tải dưới lớp loang', async ({ page }) => {
    let sent = 0;
    await page.route('**/api/auth/demo', async (r) => {
      sent++;
      await new Promise((ok) => setTimeout(ok, 1000));
      await r.continue();
    });
    let layerAtFeed: Promise<number> | undefined;
    page.on('request', (r) => {
      if (/\/api\/feed(\?|$)/.test(r.url())) layerAtFeed ??= bloom(page).count();
    });
    await page.goto('/login');
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    const button = page.locator('form button[type=submit]');
    const width = (await button.boundingBox())!.width;
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Đang đăng nhập…' })).toBeVisible();
    expect((await button.boundingBox())!.width).toBe(width);
    await expect(inside(page)).toBeVisible();
    expect(await layerAtFeed).toBe(1);
    await expect(bloom(page)).toHaveCount(0);
    expect(sent).toBe(1);
  });

  test('sai mã khi bàn phím điện thoại đang mở: thấy cả lý do lẫn nút, điều đã nhập còn nguyên', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 350 });
    const message = 'Bạn đã thử sai quá nhiều lần. Hãy đợi 15 phút rồi thử lại, hoặc nhờ quản trị viên cấp lại mã.';
    await page.route('**/api/auth/demo', (r) => r.fulfill({ status: 429, json: { code: 'RATE_LIMITED', message } }));
    await submitLogin(page, 'sv2@demo.test', 'ma-sai');
    const reason = page.locator('p[role=alert]');
    const button = page.getByRole('button', { name: 'Đăng nhập' });
    await expect(reason).toHaveText(message);
    await expect(reason).toBeInViewport({ ratio: 1 });
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await reason.boundingBox())!.y).toBeLessThan((await button.boundingBox())!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await expect(page.getByLabel('Email')).toHaveValue('sv2@demo.test');
    await expect(page.getByLabel('Mã truy cập')).toHaveValue('ma-sai');

    await page.unroute('**/api/auth/demo');
    await page.route('**/api/auth/demo', (r) => r.abort());
    await button.click();
    await expect(reason).toContainText('Không kết nối được máy chủ');
  });

  test('bỏ trống hoặc gõ sai email: lời nhắc tiếng Việt cạnh ô, con trỏ về ô đó, sửa xong thì mất', async ({ page }) => {
    let sent = 0;
    page.on('request', (r) => (sent += Number(r.url().endsWith('/api/auth/demo'))));
    await page.goto('/login');
    const email = page.getByLabel('Email');
    const passcode = page.getByLabel('Mã truy cập');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(email).toBeFocused();
    await expect(email).toHaveAccessibleDescription(/Nhập email/);
    await expect(passcode).toHaveAccessibleDescription(/Nhập mã truy cập/);
    await email.fill('sv1');
    await expect(email).toHaveAccessibleDescription(/Nhập email/);
    await email.fill('sv1@demo.test');
    await expect(email).toHaveAccessibleDescription('');
    await page.keyboard.press('Enter');
    await expect(passcode).toBeFocused();
    await passcode.fill('x');
    await expect(passcode).toHaveAccessibleDescription('');
    expect(sent).toBe(0);
  });

  test('chưa biết cách đăng nhập thì có khung chờ; hỏng thì thử lại được; có Google, Microsoft và lý do bị từ chối', async ({ page }) => {
    let reply = { status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } as object };
    await page.route('**/api/auth/config', async (r) => {
      const now = reply;
      await new Promise((ok) => setTimeout(ok, 800));
      await r.fulfill(now);
    });
    await page.goto('/login?error=forbidden');
    const reason = page.getByText('Tài khoản này không thuộc nhóm được phép đăng nhập bằng cách này.');
    await expect(page.getByTestId('loading')).toBeVisible();
    await expect(reason).toBeVisible();
    reply = { status: 200, json: { demo: false, google: true, microsoft: true } };
    await page.getByRole('button', { name: 'Thử lại' }).click();
    const google = page.getByRole('link', { name: 'Giảng viên: đăng nhập Google' });
    await expect(google).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sinh viên: đăng nhập Microsoft' })).toBeVisible();
    expect((await reason.boundingBox())!.y).toBeLessThan((await google.boundingBox())!.y);
  });

  test('trang sau tới chậm: báo "Đang vào…", không bấm lại được biểu mẫu; quá 10 giây thì có "Thử lại"', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/login');
    let slow = true;
    await page.route(NEXT_PAGE, (r) => (slow ? undefined : r.continue()));
    await page.getByLabel('Email').fill('sv1@demo.test');
    await page.getByLabel('Mã truy cập').fill(PASSCODE);
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    const entering = bloom(page).getByText('Đang vào…');
    await expect(entering).toHaveCSS('opacity', '0');
    await expect(entering).toHaveCSS('opacity', '1', { timeout: 4000 });
    await expect(page.locator('form')).toHaveAttribute('inert', '');
    await expect(page.getByText('trang chưa mở được')).toBeVisible({ timeout: 12_000 });
    await expect(bloom(page)).toHaveCount(0);
    slow = false;
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(inside(page)).toBeVisible();
  });

  test('giảm chuyển động: vào thẳng bảng tin, không có lớp loang', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const w = window as unknown as { bloomed: boolean };
      new MutationObserver(() => (w.bloomed ||= !!document.querySelector('[data-testid=bloom]'))).observe(document, { childList: true, subtree: true });
    });
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(inside(page)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { bloomed?: boolean }).bloomed)).toBeFalsy();
  });

  test('đăng xuất rồi bấm Back: không thấy lại nội dung bên trong', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(inside(page)).toBeVisible();
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lớp học' }).click();
    await expect(page).toHaveURL(/\/classes$/);
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Email')).toBeVisible();
    // Nếu trang cũ còn trong bộ nhớ thì nó hiện ra ngay cả khi máy chủ không trả lời.
    await page.route('**/api/**', () => undefined);
    await page.goBack();
    await expect(page).toHaveURL(/\/login\?next=%2Fclasses$/);
    await expect(page.getByTestId('bottom-nav')).toHaveCount(0);
  });

  test('chờ duyệt: đăng xuất có trạng thái chờ', async ({ page }) => {
    await submitLogin(page, 'sv1@demo.test', PASSCODE);
    await expect(inside(page)).toBeVisible();
    await page.route('**/api/me', (r) => r.fulfill({ json: { id: 'x', status: 'PENDING' } }));
    await page.route('**/api/auth/logout', async (r) => {
      await new Promise((ok) => setTimeout(ok, 1000));
      await r.continue();
    });
    await page.goto('/pending');
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page.getByRole('button', { name: 'Đang đăng xuất…' })).toBeDisabled();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('từ trang giới thiệu sang: chấm cam bay tới làm dấu nặng chữ "học"', async ({ page }) => {
    await page.addInitScript(() => {
      addEventListener('pagereveal', (e) => {
        const t = (e as unknown as { viewTransition?: { ready: Promise<void> } }).viewTransition;
        void t?.ready.then(() => {
          sessionStorage.moved = document.getAnimations().map((a) => (a.effect as KeyframeEffect).pseudoElement).join();
        });
      });
    });
    await page.goto('/');
    await page.getByRole('link', { name: 'Đăng nhập' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Vào học thôi' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.moved as string)).toContain('::view-transition-group(dau-nang)');
  });

  test.describe('tắt JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('nói rõ cần bật JavaScript', async ({ page }) => {
      await page.goto('/login');
      await expect(page.locator('noscript p')).toContainText('cần bật JavaScript');
      await expect(page.locator('noscript p')).toBeVisible();
      await expect(page.getByTestId('loading')).toBeHidden();
    });
  });
});
