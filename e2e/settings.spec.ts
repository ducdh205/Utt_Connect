import { expect, test, type Page, type Route } from '@playwright/test';
import { loginDemo } from './helpers';

const SECTIONS = [
  ['account', 'Tài khoản'],
  ['privacy', 'Riêng tư'],
  ['notifications', 'Thông báo'],
  ['appearance', 'Giao diện'],
  ['blocked', 'Người đã chặn'],
] as const;
const WHO = 'Ai được nhắn tin cho bạn';
const SEE = 'Ai được xem hồ sơ của bạn';
const ME = 'sv35@demo.test';

const main = (page: Page) => page.getByRole('main');
const list = (page: Page) => page.getByRole('navigation', { name: 'Các mục cài đặt' });
const title = (page: Page, name: string) => main(page).getByRole('heading', { name, exact: true });
const field = (page: Page, label: string) => page.getByTestId('setting').filter({ has: page.getByLabel(label) });
const policies = async (page: Page) => {
  const { messagePolicy, profilePolicy } = await (await page.request.get('/api/me')).json();
  return { messagePolicy, profilePolicy };
};

/** Đăng nhập với hai lựa chọn riêng tư về mặc định. */
async function open(page: Page, path: string, as = ME) {
  await loginDemo(page, as);
  await page.request.patch('/api/me/settings', { data: { messagePolicy: 'EVERYONE', profilePolicy: 'EVERYONE' } });
  await page.goto(path);
}

/** Giữ lại các lượt lưu để bài thử tự quyết lúc nào máy chủ trả lời. */
async function holdSaves(page: Page) {
  const held: Route[] = [];
  await page.route('**/api/me/settings', (r) => void held.push(r));
  const nth = async (n: number) => {
    await expect.poll(() => held.length).toBe(n);
    return held[n - 1];
  };
  return { held, nth };
}
const BUSY = { status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } };

/** Cỡ chữ đặt trong trình duyệt, không phải trong ứng dụng. */
async function browserFont(page: Page, px: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: px } });
}
const rootFont = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.use({ isMobile: false, hasTouch: false });

test.describe('khung Cài đặt', () => {
  test('375px: /settings chỉ có danh sách và Đăng xuất; vào từng mục, có nút về, nút quay lại của máy cũng về', async ({
    page,
  }) => {
    await open(page, '/settings');
    await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeVisible();
    await expect(list(page).getByRole('link')).toHaveCount(SECTIONS.length);
    await expect(title(page, 'Tài khoản')).toBeHidden();
    await expect(main(page).getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: /Cộng đồng|Kiểm duyệt|Quản trị/ })).toHaveCount(0);
    for (const [slug, name] of SECTIONS) {
      await list(page).getByRole('link', { name }).click();
      await expect(page).toHaveURL(new RegExp(`/settings/${slug}$`));
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeInViewport();
      await expect(list(page)).toBeHidden();
      await main(page).getByRole('link', { name: 'Về Cài đặt' }).click();
      await expect(page).toHaveURL(/\/settings$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeInViewport();
    }
    await list(page).getByRole('link', { name: 'Giao diện' }).click();
    await expect(title(page, 'Giao diện')).toBeVisible();
    await page.goBack();
    await expect(list(page)).toBeVisible();
  });

  test('1280px: danh sách bên trái, mục bên phải; /settings mở sẵn Tài khoản mà địa chỉ không đổi', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, '/settings');
    await expect(title(page, 'Tài khoản')).toBeVisible();
    await expect(page).toHaveURL(/\/settings$/);
    const [left, right] = [(await list(page).boundingBox())!, (await title(page, 'Tài khoản').boundingBox())!];
    expect(right.x).toBeGreaterThan(left.x + left.width);
    const colors = await list(page)
      .getByRole('link')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
    expect(
      colors.filter((c) => c === colors[0]),
      'chỉ Tài khoản được tô',
    ).toHaveLength(1);
    await expect(main(page).getByRole('link', { name: 'Về Cài đặt' })).toBeHidden();

    for (const [slug, name] of SECTIONS) {
      const link = list(page).getByRole('link', { name });
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/settings/${slug}$`));
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      await expect(link).toHaveAttribute('aria-current', 'page');
      // Danh sách không dựng lại khi đổi mục, nên người dùng bàn phím đi tiếp được từ đó.
      await expect(link).toBeFocused();
    }
  });

  for (const width of [375, 1280])
    test(`${width}px: mở thẳng và tải lại đúng mục; địa chỉ lạ thì báo không có, có lối về Cài đặt`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '/settings');
      await page.evaluate(() => localStorage.setItem('utt-theme', 'dark'));
      for (const [slug, name] of SECTIONS) {
        await page.goto(`/settings/${slug}`);
        await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      }
      for (const path of ['/settings/abc', '/settings/privacy/abc']) {
        await page.goto(path);
        await expect(main(page).getByText('Không có mục này')).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
        await main(page).getByRole('link', { name: 'Về Cài đặt' }).click();
        await expect(page).toHaveURL(/\/settings$/);
        await expect(list(page)).toBeVisible();
      }
    });

  test('mỗi dòng ghi lựa chọn hiện tại và đổi theo; tải hỏng thì các mục vẫn bấm được, có "Thử lại"', async ({
    page,
  }) => {
    await open(page, '/settings');
    const row = (name: string) => list(page).getByRole('link', { name });
    await expect(row('Riêng tư')).toContainText('Ai được nhắn tin: Mọi người');
    await expect(row('Giao diện')).toContainText('Theo thiết bị, cỡ chữ Thường');
    await row('Riêng tư').click();
    await page.getByLabel(WHO).selectOption('NOBODY');
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    await page.goBack();
    await expect(row('Riêng tư')).toContainText('Ai được nhắn tin: Không ai');

    await page.route('**/api/me', (r) => r.fulfill(BUSY));
    await page.goto('/settings');
    await expect(main(page).getByRole('alert').filter({ hasText: 'Không tải được cài đặt.' })).toBeVisible();
    await expect(list(page)).not.toContainText('Ai được nhắn tin');
    await row('Riêng tư').click();
    await expect(title(page, 'Riêng tư')).toBeVisible();
    // Thư viện tự thử thêm một lần rồi mới thôi.
    await expect(main(page).getByRole('button', { name: 'Thử lại' })).toBeEnabled();
    await expect(page.getByLabel(WHO)).toHaveCount(0);
    await page.unroute('**/api/me');
    await main(page).getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByLabel(WHO)).toHaveValue('NOBODY');
  });
});

test.describe('Tài khoản', () => {
  test('có tên, email, mã, tên khoa, vai trò; thiếu mã hay khoa thì ẩn dòng; sửa ở trang cá nhân', async ({ page }) => {
    await open(page, '/settings/account');
    const me = await (await page.request.get('/api/me')).json();
    const { department } = await (await page.request.get(`/api/users/${me.id}`)).json();
    const info = page.getByTestId('account-info');
    for (const text of [me.name, me.email, me.studentCode, department.name, 'Sinh viên'])
      await expect(info).toContainText(text);
    await expect(info).not.toContainText(me.departmentId);
    await expect(main(page).getByText('Thông tin sai thì báo quản trị viên của trường.')).toBeVisible();
    await main(page).getByRole('link', { name: 'Sửa trang cá nhân' }).click();
    await expect(page).toHaveURL(new RegExp(`/u/${me.id}$`));

    await page.route('**/api/me', (r) => r.fulfill({ json: { ...me, studentCode: null } }));
    await page.route(`**/api/users/${me.id}`, async (r) =>
      r.fulfill({ json: { ...(await (await r.fetch()).json()), department: null } }),
    );
    await page.goto('/settings/account');
    await expect(info).toContainText(me.email);
    await page.waitForLoadState('networkidle');
    await expect(info).not.toContainText(/Mã sinh viên|Khoa|null/);
  });

  test('đang bị hạn chế: thấy một lần, đủ việc nào tới lúc nào, ở /settings và Tài khoản; gỡ rồi thì hết', async ({
    page,
    browser,
  }) => {
    const ctx = await browser.newContext();
    const mod = await ctx.newPage();
    await loginDemo(mod, 'mod@demo.test');
    await open(page, '/settings', 'sv36@demo.test');
    const { id: userId } = await (await page.request.get('/api/me')).json();
    const notice = page.getByRole('region', { name: 'Tài khoản đang bị hạn chế' }).filter({ visible: true });
    const lift = async () => {
      const { items } = await (await mod.request.get(`/api/moderation/restrictions?userId=${userId}`)).json();
      for (const r of items) await mod.request.delete(`/api/moderation/restrictions/${r.id}`);
    };
    await lift();
    try {
      for (const feature of ['POST', 'CHAT'])
        expect(
          (
            await mod.request.post('/api/moderation/restrictions', { data: { userId, feature, durationHours: 24 } })
          ).ok(),
        ).toBe(true);
      const when = /đến \d\d:\d\d \d\d\/\d\d\/\d{4}/;
      for (const width of [375, 1280])
        for (const path of ['/settings', '/settings/account']) {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(path);
          await expect(notice).toHaveCount(1);
          await expect(notice).toBeInViewport();
          await expect(notice.getByRole('listitem')).toHaveCount(2);
          await expect(notice).toContainText(new RegExp(`Không được đăng bài ${when.source}`));
          await expect(notice).toContainText(new RegExp(`Không được nhắn tin ${when.source}`));
        }
    } finally {
      await lift();
      await ctx.close();
    }
    await page.goto('/settings/account');
    await expect(page.getByTestId('account-info')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(notice).toHaveCount(0);
  });
});

test.describe('Riêng tư: đổi là lưu ngay', () => {
  test('hai câu giải thích luôn hiện; đổi rồi tải lại vẫn còn; không có nút Lưu; máy khác đổi ô kia thì không bị ghi đè', async ({
    page,
  }) => {
    await open(page, '/settings/privacy');
    const [who, see] = [page.getByLabel(WHO), page.getByLabel(SEE)];
    await expect(who).toHaveAccessibleDescription(
      'Những người này vẫn nhắn được: giảng viên đang hoặc từng dạy bạn, người đã có cuộc trò chuyện với bạn, người xem tin bán ở Chợ và bài ở Cộng đồng của bạn. Muốn dừng hẳn một người thì chặn người đó.',
    );
    await expect(see).toHaveAccessibleDescription('Bài bạn đăng ở bảng tin và hội nhóm vẫn hiện như thường.');
    await expect(main(page).getByRole('button', { name: /Lưu/ })).toHaveCount(0);
    await expect(who.getByRole('option')).toHaveText(['Mọi người', 'Người chung lớp', 'Không ai']);

    // Máy khác đổi ô thứ hai trong lúc trang này đang mở.
    await page.request.patch('/api/me/settings', { data: { profilePolicy: 'NOBODY' } });
    await who.selectOption('CLASSMATES');
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    await page.reload();
    await expect(who).toHaveValue('CLASSMATES');
    await expect(see).toHaveValue('NOBODY');
    expect(await policies(page)).toEqual({ messagePolicy: 'CLASSMATES', profilePolicy: 'NOBODY' });
  });

  test('mạng chậm: "Đang lưu…" ở đúng ô, ô kia vẫn đổi được', async ({ page }) => {
    await open(page, '/settings/privacy');
    const { nth } = await holdSaves(page);
    await page.getByLabel(WHO).selectOption('NOBODY');
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đang lưu…');
    await expect(page.getByLabel(WHO)).toHaveValue('NOBODY');
    await expect(field(page, SEE).getByRole('status')).toHaveText('');
    const first = await nth(1);
    await page.getByLabel(SEE).selectOption('CLASSMATES');
    await expect(field(page, SEE).getByRole('status')).toHaveText('Đang lưu…');
    // Hai ô khác nhau không chờ nhau; ô lưu xong sau không kéo ô kia về giá trị cũ.
    await (await nth(2)).continue();
    await expect(field(page, SEE).getByRole('status')).toHaveText('Đã lưu');
    await expect(page.getByLabel(WHO)).toHaveValue('NOBODY');
    await first.continue();
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    await expect(page.getByLabel(SEE)).toHaveValue('CLASSMATES');
    expect(await policies(page)).toEqual({ messagePolicy: 'NOBODY', profilePolicy: 'CLASSMATES' });
  });

  test('375px, cỡ Rất lớn: chữ "Đang lưu…" hiện ra không đẩy ô chọn đi chỗ khác', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('utt-font-size', 'xlarge'));
    await open(page, '/settings/privacy');
    await holdSaves(page);
    const who = page.getByLabel(WHO);
    await expect(who).toBeVisible();
    // Chờ trang trượt vào xong rồi mới đo.
    await page.waitForTimeout(400);
    const before = (await who.boundingBox())!.y;
    await who.selectOption('NOBODY');
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đang lưu…');
    expect((await who.boundingBox())!.y).toBe(before);
  });

  test('mất mạng: ô về giá trị cũ, lỗi ở đúng ô; đổi lại được thì lỗi mất', async ({ page }) => {
    await open(page, '/settings/privacy');
    await page.route('**/api/me/settings', (r) => r.abort());
    await page.getByLabel(WHO).selectOption('NOBODY');
    await expect(field(page, WHO).getByRole('alert')).toContainText('Không kết nối được máy chủ.');
    await expect(page.getByLabel(WHO)).toHaveValue('EVERYONE');
    await expect(field(page, SEE).getByRole('alert')).toHaveCount(0);
    await page.unroute('**/api/me/settings');
    await page.getByLabel(WHO).selectOption('NOBODY');
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    await expect(field(page, WHO).getByRole('alert')).toHaveCount(0);
  });

  test('bấm nhanh ba lần khi mạng chậm: gửi lần lượt, màn hình và máy chủ cùng dừng ở lựa chọn thứ ba', async ({
    page,
  }) => {
    await open(page, '/settings/privacy');
    const { held, nth } = await holdSaves(page);
    const who = page.getByLabel(WHO);
    for (const v of ['CLASSMATES', 'NOBODY', 'CLASSMATES']) await who.selectOption(v);
    for (const n of [1, 2, 3]) {
      const save = await nth(n);
      await page.waitForTimeout(150);
      expect(held, 'lượt sau chờ lượt trước xong').toHaveLength(n);
      await expect(who).toHaveValue('CLASSMATES');
      await expect(field(page, WHO).getByRole('status')).toHaveText('Đang lưu…');
      await save.continue();
    }
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    expect(held.map((r) => r.request().postDataJSON().messagePolicy)).toEqual(['CLASSMATES', 'NOBODY', 'CLASSMATES']);
    expect((await policies(page)).messagePolicy).toBe('CLASSMATES');
    await page.reload();
    await expect(who).toHaveValue('CLASSMATES');
  });

  test('bấm nhanh ba lần: lượt giữa hỏng mà lượt cuối được thì không báo lỗi; lượt cuối hỏng thì về giá trị máy chủ nhận gần nhất', async ({
    page,
  }) => {
    await open(page, '/settings/privacy');
    const { nth } = await holdSaves(page);
    const who = page.getByLabel(WHO);
    const error = field(page, WHO).getByRole('alert');
    for (const v of ['CLASSMATES', 'EVERYONE', 'NOBODY']) await who.selectOption(v);
    await (await nth(1)).continue();
    await (await nth(2)).fulfill(BUSY);
    await nth(3);
    await expect(error).toHaveCount(0);
    await expect(who).toHaveValue('NOBODY');
    await (await nth(3)).continue();
    await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
    await expect(error).toHaveCount(0);
    await expect(who).toHaveValue('NOBODY');

    for (const v of ['CLASSMATES', 'EVERYONE']) await who.selectOption(v);
    await (await nth(4)).continue();
    await (await nth(5)).fulfill(BUSY);
    await expect(error).toHaveText('Máy chủ bận.');
    await expect(who).toHaveValue('CLASSMATES');
    expect((await policies(page)).messagePolicy).toBe('CLASSMATES');
  });

  test('đổi rồi quay ra ngay khi mạng chậm: danh sách đã ghi lựa chọn mới, máy chủ vẫn nhận; các lượt còn chờ cũng được gửi', async ({
    page,
  }) => {
    await open(page, '/settings');
    await list(page).getByRole('link', { name: 'Riêng tư' }).click();
    const { nth } = await holdSaves(page);
    for (const v of ['CLASSMATES', 'NOBODY']) await page.getByLabel(WHO).selectOption(v);
    await page.goBack();
    const row = list(page).getByRole('link', { name: 'Riêng tư' });
    await expect(row).toContainText('Ai được nhắn tin: Không ai');
    await (await nth(1)).continue();
    await expect(row).toContainText('Ai được nhắn tin: Không ai');
    await (await nth(2)).continue();
    await expect.poll(async () => (await policies(page)).messagePolicy).toBe('NOBODY');
    await expect(row).toContainText('Ai được nhắn tin: Không ai');
    await expect(page.getByTestId('notice')).toHaveCount(0);
  });

  for (const [width, leave] of [
    [375, 'Chợ'],
    [1280, 'Tài khoản'],
  ] as const)
    test(`${width}px: đổi rồi rời trang mà lưu hỏng: báo ở trang vừa tới, đóng được; quay lại thì ô là giá trị cũ kèm lỗi`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, '/settings/privacy');
      const { nth } = await holdSaves(page);
      await page.getByLabel(WHO).selectOption('NOBODY');
      const save = await nth(1);
      const at = width === 375 ? page.getByTestId('bottom-nav') : list(page);
      await at.getByRole('link', { name: leave }).click();
      await expect(page.getByLabel(WHO)).toHaveCount(0);
      await save.fulfill(BUSY);
      const notice = page.getByTestId('notice');
      await expect(notice).toContainText(`Chưa lưu được “${WHO}”. Máy chủ bận.`);
      await expect(notice).toBeInViewport({ ratio: 1 });
      await notice.getByRole('button', { name: 'Đóng' }).click();
      await expect(notice).toHaveCount(0);
      await page.goBack();
      await expect(page.getByLabel(WHO)).toHaveValue('EVERYONE');
      await expect(field(page, WHO).getByRole('alert')).toHaveText('Máy chủ bận.');
    });
});

test('giờ yên lặng: đủ hai ô thì rời ô hoặc nhấn Enter là lưu; thiếu một đầu thì nhắc, chưa gửi; xóa cả hai là tắt', async ({
  page,
}) => {
  await loginDemo(page, ME);
  const quiet = async () => {
    const { quietFrom, quietTo } = await (await page.request.get('/api/me')).json();
    return [quietFrom, quietTo];
  };
  await page.request.patch('/api/me/settings', { data: { quietFrom: null, quietTo: null } });
  await page.goto('/settings/notifications');
  const [from, to] = [page.getByLabel('Từ', { exact: true }), page.getByLabel('Đến', { exact: true })];
  const missing = main(page).getByRole('alert').filter({ hasText: 'Hãy điền cả hai ô Từ và Đến' });
  const status = page.getByTestId('setting').getByRole('status');
  await from.fill('22:30');
  await to.focus();
  await expect(missing).toHaveCount(0);
  await to.blur();
  await expect(missing).toBeVisible();
  expect(await quiet()).toEqual([null, null]);
  await to.fill('06:00');
  await to.press('Enter');
  await expect(status).toHaveText('Đã lưu');
  await expect(missing).toHaveCount(0);
  await page.reload();
  await expect(from).toHaveValue('22:30');
  await expect(to).toHaveValue('06:00');
  await from.fill('');
  await to.fill('');
  await to.blur();
  await expect(status).toHaveText('Đã lưu');
  expect(await quiet()).toEqual([null, null]);
});

test.describe('Giao diện', () => {
  const size = (page: Page, name: string) =>
    page.getByRole('group', { name: 'Cỡ chữ' }).getByRole('radio', { name, exact: true });

  test('chọn cỡ chữ: cả trang đổi ngay; tải lại đúng ngay khung hình đầu; tính thêm trên cỡ chữ của trình duyệt', async ({
    page,
  }) => {
    await loginDemo(page, ME);
    await page.goto('/settings/appearance');
    await expect(size(page, 'Thường')).toBeChecked();
    expect(await rootFont(page)).toBe('16px');
    await size(page, 'Lớn').click();
    expect(await rootFont(page)).toBe('18px');
    await size(page, 'Rất lớn').click();
    expect(await rootFont(page)).toBe('20px');
    await expect(page.getByTestId('font-sample')).toHaveCSS('font-size', '20px');
    await expect(main(page).getByText('chỉ áp dụng cho máy đang dùng')).toBeVisible();

    await page.addInitScript(() => {
      const w = window as unknown as { sizes: string[] };
      w.sizes = [];
      const look = () => {
        if (document.body) w.sizes.push(getComputedStyle(document.documentElement).fontSize);
        requestAnimationFrame(look);
      };
      look();
    });
    await page.reload();
    await expect(size(page, 'Rất lớn')).toBeChecked();
    expect(await page.evaluate(() => [...new Set((window as unknown as { sizes: string[] }).sizes)])).toEqual(['20px']);
    await page.getByRole('link', { name: 'Về Cài đặt' }).click();
    await expect(list(page).getByRole('link', { name: 'Giao diện' })).toContainText('cỡ chữ Rất lớn');

    await browserFont(page, 20);
    expect(await rootFont(page)).toBe('25px');
  });

  test('trình duyệt chặn lưu trữ: trang vẫn mở, đổi được cho lần này', async ({ page }) => {
    await loginDemo(page, ME);
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('bị chặn', 'SecurityError');
        },
      }),
    );
    await page.goto('/settings/appearance');
    await size(page, 'Rất lớn').click();
    await expect(size(page, 'Rất lớn')).toBeChecked();
    expect(await rootFont(page)).toBe('20px');
    await page.getByRole('radio', { name: 'Tối' }).click();
    await expect(page.getByRole('radio', { name: 'Tối' })).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('375px, cỡ Rất lớn: các trang chính và mọi mục cài đặt không cuộn ngang, thanh dưới không che nút', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await loginDemo(page, 'sv1@demo.test');
    await page.addInitScript(() => localStorage.setItem('utt-font-size', 'xlarge'));
    for (const path of [
      '/',
      '/chat',
      '/classes',
      '/groups',
      '/community',
      '/market',
      '/notifications',
      '/settings',
      ...SECTIONS.map(([s]) => `/settings/${s}`),
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('loading')).toHaveCount(0);
      expect(await rootFont(page), path).toBe('20px');
      expect.soft(await overflow(page), `${path} cuộn ngang`).toBeLessThanOrEqual(0);
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              window.scrollTo(0, document.documentElement.scrollHeight);
              const nav = document.querySelector('[data-testid=bottom-nav]')!.getBoundingClientRect();
              return [...document.querySelectorAll('main :is(a, button, input, select)')]
                .filter((e) => {
                  const r = e.getBoundingClientRect();
                  return r.width && r.bottom > nav.top + 1 && r.top < nav.bottom;
                })
                .map((e) => e.textContent!.slice(0, 40))
                .join('|');
            }),
          `${path}: nút nằm dưới thanh dưới khi đã cuộn hết`,
        )
        .toBe('');
    }
  });
});

for (const width of [375, 1280])
  test(`${width}px: vùng bấm từ 44px; chữ trình duyệt 200% không cuộn ngang`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginDemo(page, ME);
    const paths = [['/settings', 'Cài đặt'], ...SECTIONS.map(([s, name]) => [`/settings/${s}`, name])];
    const go = async ([path, name]: string[]) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    };
    for (const at of paths) {
      await go(at);
      const small = await main(page)
        .locator('a, button, select, input')
        .filter({ visible: true })
        .evaluateAll((els) =>
          els.flatMap((el) => {
            // Ô tròn nằm trong nhãn: bấm đâu trên nhãn cũng được.
            const r = (el.closest('label:has(input[type=radio])') ?? el).getBoundingClientRect();
            return r.width < 44 || r.height < 44 ? [`${el.tagName} ${el.textContent} ${r.width}x${r.height}`] : [];
          }),
        );
      expect.soft(small, at[0]).toEqual([]);
    }
    await browserFont(page, 32);
    for (const at of paths) {
      await go(at);
      expect(await rootFont(page)).toBe('32px');
      expect.soft(await overflow(page), at[0]).toBeLessThanOrEqual(0);
    }
  });

test('chỉ dùng bàn phím: từ danh sách vào mục, đổi lựa chọn, quay về', async ({ page }) => {
  await open(page, '/settings');
  const row = list(page).getByRole('link', { name: 'Riêng tư' });
  await row.focus();
  await page.keyboard.press('Enter');
  const who = page.getByRole('combobox', { name: WHO });
  await expect(who).toBeVisible();
  const tabTo = async (target: typeof who) => {
    for (let i = 0; i < 6 && !(await target.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
  };
  // Tiêu điểm vào ngay phần nội dung, không phải đi lại từ đầu trang.
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('main'))).toBe(true);
  await tabTo(who);
  await page.keyboard.press('ArrowDown');
  await expect(who).toHaveValue('CLASSMATES');
  await expect(field(page, WHO).getByRole('status')).toHaveText('Đã lưu');
  await expect(who).toBeFocused();

  await page.goto('/settings/appearance');
  const theme = page.getByRole('group', { name: 'Màu giao diện' });
  await tabTo(theme.getByRole('radio', { name: 'Theo thiết bị' }));
  await page.keyboard.press('ArrowLeft');
  await expect(theme.getByRole('radio', { name: 'Tối' })).toBeChecked();
  await tabTo(page.getByRole('group', { name: 'Cỡ chữ' }).getByRole('radio', { name: 'Thường' }));
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Lớn', exact: true })).toBeChecked();
});
