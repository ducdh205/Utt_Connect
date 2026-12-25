import { expect, test, type Browser, type Page } from '@playwright/test';
import { loginDemo, readAll } from './helpers';

const CATEGORIES = {
  CLASS: 'Thông báo của lớp',
  DEADLINE: 'Hạn nộp và lịch thi',
  COMMENT: 'Bình luận',
  REACTION: 'Cảm xúc',
  QA: 'Hỏi đáp và kinh nghiệm môn',
  GROUP: 'Hội nhóm',
  MESSAGE: 'Tin nhắn riêng',
};
const PATH = '/settings/notifications';
const ME = 'sv41@demo.test';
const FRIEND = 'sv42@demo.test';
const BUSY = { status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } };

const main = (page: Page) => page.getByRole('main');
const level = (page: Page, label: string) => page.getByRole('combobox', { name: label, exact: true });
const setting = (page: Page, label: string) =>
  page.getByTestId('setting').filter({ has: page.getByRole('combobox', { name: label, exact: true }) });
const saved = (page: Page, label: string) => expect(setting(page, label).getByRole('status')).toHaveText('Đã lưu');
const machine = (page: Page) => page.getByTestId('push-toggle');
const row = (page: Page) =>
  page.getByRole('navigation', { name: 'Các mục cài đặt' }).getByRole('link', { name: 'Thông báo' });
const get = async (page: Page, path: string) => (await page.request.get(`/api${path}`)).json();
const send = async (page: Page, method: 'post' | 'patch' | 'delete', path: string, data?: object) => {
  const res = await page.request[method](`/api${path}`, data ? { data } : {});
  expect(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`).toBe(true);
  return res.json();
};

/** Đăng nhập với mọi lựa chọn thông báo về mặc định. Đặt 'PUSH' là máy chủ xóa dòng đã lưu, y như người chưa đặt gì. */
async function login(page: Page, as = ME) {
  await loginDemo(page, as);
  for (const category of Object.keys(CATEGORIES))
    await send(page, 'patch', '/me/notification-settings', { category, level: 'PUSH' });
  await send(page, 'patch', '/me/settings', { quietFrom: null, quietTo: null });
}

async function openAs(browser: Browser, as: string) {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
  await login(page, as);
  return page;
}

async function makeGroup(leader: Page, members: Page[] = [], name = `Nhóm báo ${Date.now()}`) {
  const { id } = await send(leader, 'post', '/groups', { name, visibility: 'PUBLIC' });
  for (const m of members) await send(m, 'post', `/groups/${id}/join`);
  return { id: id as string, name };
}

/**
 * Trình duyệt thử không tới được dịch vụ đẩy và luôn chặn quyền: giả phần của trình duyệt (nhớ như thật qua các lần mở
 * trang), còn máy chủ là thật. `permission`: quyền lúc đầu.
 */
async function fakePush(page: Page, permission: NotificationPermission = 'default') {
  await page.context().addInitScript((first) => {
    if (!('PushManager' in window)) return;
    Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem('thu-quyen') ?? first });
    Notification.requestPermission = async () => {
      localStorage.setItem('thu-quyen', 'granted');
      return 'granted';
    };
    const current = () => {
      const endpoint = localStorage.getItem('thu-dang-ky');
      if (!endpoint) return null;
      return {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: 'khoa', auth: 'khoa' } }),
        unsubscribe: async () => {
          localStorage.removeItem('thu-dang-ky');
          return true;
        },
      } as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async () => current();
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem('thu-dang-ky', `https://fcm.googleapis.com/fcm/send/thu-${crypto.randomUUID()}`);
      return current()!;
    };
  }, permission);
  await page.context().route('**/api/push/vapid-key', (r) => r.fulfill({ json: { publicKey: 'AAAA' } }));
}

/** Mở hộp "Thông báo của nhóm" từ menu của nhóm. */
async function openPicker(page: Page) {
  await page.getByRole('button', { name: 'Tùy chọn cho hội nhóm' }).click();
  await page.getByRole('menuitem', { name: 'Thông báo của nhóm' }).click();
  await expect(picker(page)).toBeVisible();
}
const picker = (page: Page) => page.getByRole('dialog', { name: 'Thông báo của nhóm' });
const closePicker = (page: Page) => picker(page).getByRole('button', { name: 'Xong' }).click();

async function turnOn(page: Page) {
  await page.goto(PATH);
  await machine(page).getByRole('button', { name: 'Bật thông báo' }).click();
  await expect(machine(page)).toContainText('Máy này đang nhận thông báo.');
}
/** Các lần ứng dụng hỏi máy chủ "máy này còn nhận không" và câu trả lời. */
function watchResume(page: Page) {
  const answers: unknown[] = [];
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/push/resume'))
      answers.push(
        r.ok()
          ? await r.json().then(
              (b) => b.on,
              () => null,
            )
          : r.status(),
      );
  });
  return answers;
}

test.use({ isMobile: false, hasTouch: false });

test.describe('trên máy này', () => {
  test('bật, tải lại vẫn bật; tự tắt thì mở lại nhiều lần vẫn tắt, danh sách Cài đặt nói đúng', async ({ page }) => {
    await fakePush(page);
    await login(page);
    await page.goto('/settings');
    await expect(row(page)).toContainText('Máy này: đang tắt');
    await turnOn(page);
    await expect(machine(page)).toContainText('Đừng bật trên máy dùng chung.');
    await page.reload();
    await expect(machine(page)).toContainText('Máy này đang nhận thông báo.');
    await page.getByRole('link', { name: 'Về Cài đặt' }).click();
    await expect(row(page)).toContainText('Máy này: đang bật');
    await row(page).click();
    await machine(page).getByRole('button', { name: 'Tắt thông báo' }).click();
    // Mọi loại đang là "Báo ra màn hình" mà máy này im: phải nói rõ.
    const silent = 'Máy này đang tắt thông báo nên không hiện gì, kể cả loại bạn chọn “Báo ra màn hình”.';
    await expect(machine(page)).toContainText(silent);
    for (let i = 0; i < 2; i++) {
      await page.goto('/');
      await page.goto('/settings');
      await expect(row(page)).toContainText('Máy này: đang tắt');
    }
  });

  test('cùng người đăng nhập đè: mở trang nào cũng tự nhận tiếp, không phải bật', async ({ page }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    await login(page);
    const answers = watchResume(page);
    await page.goto('/classes');
    await expect.poll(() => answers[0]).toBe(true);
    await page.goto(PATH);
    await expect(machine(page)).toContainText('Máy này đang nhận thông báo.');
  });

  test('mở /login khi vẫn đang đăng nhập: vào thẳng ứng dụng và nối lại thông báo', async ({ page }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    await login(page);
    const answers = watchResume(page);
    await page.goto('/login');
    await expect(page).toHaveURL((u) => u.pathname === '/');
    await expect.poll(() => answers[0]).toBe(true);
    await page.goto(PATH);
    await expect(machine(page)).toContainText('Máy này đang nhận thông báo.');
  });

  test('tự đăng xuất rồi vào lại: ghi "đang tắt", thẻ chào mừng không tích; bật một lần là nhận lại', async ({
    page,
  }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    const step = page.getByTestId('welcome-card').getByRole('link', { name: /^Bật thông báo/ });
    await page.goto('/');
    await expect(step).toHaveAccessibleName('Bật thông báo (đã xong)');
    await page.goto('/settings');
    await main(page).getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await login(page);
    await page.goto('/');
    await expect(step).toHaveAccessibleName('Bật thông báo');
    await expect(step).toHaveAttribute('href', PATH);
    await page.goto('/settings');
    await expect(row(page)).toContainText('Máy này: đang tắt');
    await turnOn(page);
  });

  test('người khác vào trên máy đã bật: thấy "đang tắt" dù trình duyệt đã cho phép; bật thì là của người đó', async ({
    page,
  }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    await login(page, FRIEND);
    await page.goto('/');
    await page.goto(PATH);
    await expect(machine(page).getByRole('button', { name: 'Bật thông báo' })).toBeVisible();
    await turnOn(page);
    await login(page);
    await page.goto(PATH);
    await expect(machine(page).getByRole('button', { name: 'Bật thông báo' })).toBeVisible();
  });

  test('mở lúc mất mạng: ghi "chưa kiểm tra được", không ghi "đang tắt"; có mạng lại thì tự nối, không cần tải lại', async ({
    page,
  }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    await login(page);
    await page.route('**/api/push/resume', (r) => r.abort());
    await page.goto(PATH);
    await expect(machine(page)).toContainText('Chưa kiểm tra được máy này có nhận thông báo không.');
    await expect(machine(page).getByRole('button', { name: 'Thử lại' })).toBeVisible();
    await expect(machine(page)).not.toContainText('đang tắt');
    await page.getByRole('link', { name: 'Về Cài đặt' }).click();
    await expect(row(page)).toContainText('Máy này: chưa kiểm tra được');
    await page.unroute('**/api/push/resume');
    const answers = watchResume(page);
    await page.evaluate(() => ['offline', 'online'].forEach((e) => dispatchEvent(new Event(e))));
    await expect(row(page)).toContainText('Máy này: đang bật');
    await expect.poll(() => answers[0]).toBe(true);
  });

  test('máy chủ lỗi 5xx: quay lại ứng dụng thì hỏi lại; cứ để yên cũng tự hỏi lại tới khi được', async ({ page }) => {
    await fakePush(page);
    await login(page);
    await turnOn(page);
    await login(page);
    await page.clock.install();
    let asked = 0;
    await page.route('**/api/push/resume', (r) => (asked++, r.fulfill(BUSY)));
    // Không phải trang Cài đặt: việc nối lại không dựa vào người dùng mở đúng chỗ.
    await page.goto('/classes');
    await expect.poll(() => asked).toBe(1);
    await page.clock.runFor(2000);
    await expect.poll(() => asked, 'thư viện tự thử thêm một lần').toBe(2);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await expect.poll(() => asked).toBeGreaterThanOrEqual(3);
    await page.clock.runFor(2000);
    await page.unroute('**/api/push/resume');
    const answers = watchResume(page);
    await page.clock.runFor(35_000);
    await expect.poll(() => answers[0]).toBe(true);
    const count = answers.length;
    await page.clock.runFor(120_000);
    expect(answers.length, 'được rồi thì thôi hỏi').toBe(count);
  });

  test('đăng nhập ở thẻ khác: cùng người thì thẻ đang mở tự nối lại; khác người thì thẻ đó thành "đang tắt"', async ({
    page,
  }) => {
    await fakePush(page);
    await login(page);
    const tab = await page.context().newPage();
    await turnOn(tab);
    await tab.waitForLoadState('networkidle');
    let loads = 0;
    tab.on('domcontentloaded', () => void loads++);
    const answers = watchResume(tab);
    await loginDemo(page, ME);
    await expect.poll(() => answers.at(-1)).toBe(true);
    await expect(machine(tab)).toContainText('Máy này đang nhận thông báo.');
    expect(loads).toBe(0);

    await loginDemo(page, FRIEND);
    await expect(machine(tab).getByRole('button', { name: 'Bật thông báo' })).toBeVisible();
    expect(loads).toBe(1);
  });

  test('từng trạng thái nói phải làm gì tiếp; cho phép lại rồi quay về thì tự đúng', async ({ page, browser }) => {
    await fakePush(page, 'denied');
    await login(page);
    await page.goto(PATH);
    await expect(machine(page)).toContainText(
      'Trình duyệt đang chặn thông báo của UTT Connect. Hãy cho phép lại trong cài đặt trình duyệt.',
    );
    await expect(machine(page).getByRole('button')).toHaveCount(0);
    await expect(machine(page)).toContainText('Các lựa chọn bên dưới áp dụng cho mọi máy của bạn.');
    await expect(machine(page)).not.toContainText('Nút này');
    await page.evaluate(() => {
      localStorage.setItem('thu-quyen', 'default');
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    await expect(machine(page).getByRole('button', { name: 'Bật thông báo' })).toBeVisible();
    await expect(machine(page)).toContainText('Nút này chỉ cho máy đang dùng, các lựa chọn bên dưới');

    const others = [
      [{}, 'Trình duyệt này chưa hỗ trợ thông báo', 'chưa hỗ trợ'],
      [
        { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' },
        'thêm UTT Connect vào màn hình chính',
        'cần thêm vào màn hình chính',
      ],
    ] as const;
    for (const [options, text, short] of others) {
      const other = await (await browser.newContext(options)).newPage();
      await other.addInitScript(() => Reflect.deleteProperty(window, 'PushManager'));
      await loginDemo(other, ME);
      await other.goto(PATH);
      await expect(machine(other)).toContainText(text);
      await other.goto('/settings');
      await expect(row(other)).toContainText(`Máy này: ${short}`);
      await other.context().close();
    }
  });
});

test.describe('theo loại', () => {
  test('đủ bảy loại, đúng các mức, mặc định "Báo ra màn hình"; hai loại không tắt hẳn được thì nói lý do', async ({
    page,
  }) => {
    await login(page);
    await page.goto(PATH);
    const all = ['Báo ra màn hình', 'Chỉ hiện trong ứng dụng', 'Tắt'];
    for (const [code, label] of Object.entries(CATEGORIES)) {
      const box = level(page, label);
      await expect(box).toHaveValue('PUSH');
      const options =
        code === 'MESSAGE' ? [all[0], all[2]] : code === 'CLASS' || code === 'DEADLINE' ? all.slice(0, 2) : all;
      await expect(box.getByRole('option')).toHaveText(options);
      if (options.length === 2 && code !== 'MESSAGE')
        await expect(box).toHaveAccessibleDescription(/Không tắt hẳn được, để bạn không lỡ việc học\./);
    }
    await expect(level(page, CATEGORIES.MESSAGE)).toHaveAccessibleDescription(
      /Tắt thì tin nhắn vẫn tới, chỉ là không báo ra màn hình\./,
    );
    await expect(main(page)).toContainText('Tắt: không báo, và cũng không có trong mục Thông báo.');
  });

  test('375px, chữ 200%: đọc được hết mức đang chọn, kể cả mức dài nhất; ô chọn vẫn bấm được cả vùng', async ({
    page,
  }) => {
    await login(page);
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(PATH);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const box = level(page, CATEGORIES.COMMENT);
    for (const [value, text] of [
      ['PUSH', 'Báo ra màn hình'],
      ['APP', 'Chỉ hiện trong ứng dụng'],
    ]) {
      await box.selectOption(value);
      // Trình duyệt vẽ chữ của ô chọn trên đúng một dòng, dài quá thì cắt: đo chữ thật sự hiện ra.
      const shown = await box.evaluate((el: HTMLSelectElement, text) => {
        const words = [...el.parentElement!.querySelectorAll('span')].find((x) => x.textContent === text);
        const css = getComputedStyle(el);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = css.font;
        const need = pen.measureText(text).width;
        const room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
        return words ? words.scrollWidth <= words.clientWidth && words.clientHeight > 0 : need <= room - 20;
      }, text);
      expect(shown, text).toBe(true);
      const area = (await box.boundingBox())!;
      expect(area.height).toBeGreaterThanOrEqual(44);
      expect(area.x + area.width).toBeLessThanOrEqual(375);
    }
  });

  test('đổi hai loại khi mạng chậm, trả lời về ngược thứ tự: không loại nào bị kéo về giá trị cũ; mất mạng thì báo đúng ô', async ({
    page,
  }) => {
    await login(page);
    await page.goto(PATH);
    const held: (() => Promise<void>)[] = [];
    await page.route('**/api/me/notification-settings', async (r) => {
      if (r.request().method() === 'GET') return r.continue();
      const response = await r.fetch();
      held.push(() => r.fulfill({ response }));
    });
    await level(page, 'Bình luận').selectOption('OFF');
    await expect.poll(() => held.length).toBe(1);
    await level(page, 'Cảm xúc').selectOption('APP');
    await expect.poll(() => held.length).toBe(2);
    await held[1]();
    await saved(page, 'Cảm xúc');
    await held[0]();
    await saved(page, 'Bình luận');
    await expect(level(page, 'Cảm xúc')).toHaveValue('APP');
    await expect(level(page, 'Bình luận')).toHaveValue('OFF');
    await page.unroute('**/api/me/notification-settings');
    await page.reload();
    await expect(level(page, 'Cảm xúc')).toHaveValue('APP');
    await expect(level(page, 'Bình luận')).toHaveValue('OFF');

    await page.route('**/api/me/notification-settings', (r) => r.abort());
    await level(page, 'Cảm xúc').selectOption('OFF');
    await expect(setting(page, 'Cảm xúc').getByRole('alert')).toContainText('Không kết nối được máy chủ.');
    await expect(level(page, 'Cảm xúc')).toHaveValue('APP');
    await expect(setting(page, 'Bình luận').getByRole('alert')).toHaveCount(0);
  });

  test('tải hỏng: có "Thử lại", không hiện mức mặc định như lựa chọn của mình', async ({ page }) => {
    await login(page);
    await page.route('**/api/me/notification-settings', (r) => r.fulfill(BUSY));
    await page.goto(PATH);
    await expect(main(page).getByText('Không tải được các mức thông báo.')).toBeVisible();
    await expect(level(page, 'Bình luận')).toHaveCount(0);
    await page.unroute('**/api/me/notification-settings');
    await main(page).getByRole('button', { name: 'Thử lại' }).click();
    await expect(level(page, 'Bình luận')).toHaveValue('PUSH');
  });

  test('tắt Bình luận: có bình luận mới thì chuông không tăng, thông báo cũ còn; bật lại thì tăng', async ({
    page,
    browser,
  }) => {
    await login(page);
    await readAll(page);
    const friend = await openAs(browser, FRIEND);
    const { id } = await send(page, 'post', '/posts', { topic: 'LIFE', body: `Bài chờ bình luận ${Date.now()}` });
    const comment = () => send(friend, 'post', `/posts/${id}/comments`, { body: 'Chào bạn' });
    const total = async () => (await get(page, '/notifications?limit=50')).unreadCount as number;
    const badge = page.getByTestId('bell-badge');
    const base = await total();
    await page.goto(PATH);
    await page.waitForTimeout(1000); // chờ socket nối
    await comment();
    await expect(badge).toHaveText(String(base + 1));
    await level(page, 'Bình luận').selectOption('OFF');
    await saved(page, 'Bình luận');
    await comment();
    await page.waitForTimeout(700);
    await expect(badge).toHaveText(String(base + 1));
    expect(await total()).toBe(base + 1);
    await level(page, 'Bình luận').selectOption('PUSH');
    await saved(page, 'Bình luận');
    await comment();
    await expect(badge).toHaveText(String(base + 2));
    await friend.context().close();
  });
});

for (const width of [375, 1280])
  test.describe(`theo từng nhóm ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });
    const PICKER = 'Mức thông báo';
    const RELATED =
      'Việc liên quan đến bạn: bình luận, cảm xúc ở bài của bạn và việc duyệt bài. Tắt thì không được báo cả những việc này.';
    const WARNING = 'Bạn sẽ không biết khi có người xin vào hoặc bài chờ duyệt.';

    test('đổi ở trang nhóm thì mục Thông báo đúng ngay, và ngược lại; người quản lý chọn Tắt thì được nhắc', async ({
      page,
      browser,
    }) => {
      await login(page);
      const member = await openAs(browser, FRIEND);
      const { id, name } = await makeGroup(page, [member]);
      await page.goto(`/groups/${id}`);
      await expect(main(page).getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(level(page, PICKER), 'không chiếm chỗ ở đầu trang nhóm').toHaveCount(0);
      const menu = page.getByRole('button', { name: 'Tùy chọn cho hội nhóm' });
      await menu.click();
      await expect(page.getByRole('menuitem').first()).toHaveText('Thông báo của nhóm');
      await page.keyboard.press('Escape');
      await openPicker(page);
      await expect(level(page, PICKER)).toBeFocused();
      await expect(picker(page)).toContainText(RELATED);
      await expect(level(page, PICKER)).toHaveValue('RELATED');
      await expect(level(page, PICKER).getByRole('option')).toHaveText([
        'Mọi bài mới',
        'Việc liên quan đến bạn',
        'Tắt',
      ]);
      await expect(picker(page)).not.toContainText(WARNING);
      await level(page, PICKER).selectOption('OFF');
      await saved(page, PICKER);
      await expect(picker(page)).toContainText(WARNING);
      await closePicker(page);
      await expect(picker(page)).toHaveCount(0);
      await expect(menu).toBeFocused();
      await openPicker(page);
      await page.keyboard.press('Escape');
      await expect(picker(page)).toHaveCount(0);
      await expect(menu).toBeFocused();

      await page.evaluate(() => ((window as unknown as { cu: number }).cu = 1));
      if (width === 375) await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
      await page.getByRole('link', { name: 'Cài đặt', exact: true }).filter({ visible: true }).click();
      await row(page).click();
      await expect(level(page, name)).toHaveValue('OFF');
      await expect(setting(page, name)).toContainText(WARNING);
      await expect(main(page)).toContainText(RELATED);
      await level(page, name).selectOption('ALL');
      await saved(page, name);
      await expect(main(page)).not.toContainText(WARNING);
      for (const to of [/\/settings$/, ...(width === 375 ? [/\/menu$/] : []), new RegExp(id)]) {
        await page.evaluate(() => history.back());
        await expect(page).toHaveURL(to);
      }
      await openPicker(page);
      await expect(level(page, PICKER)).toHaveValue('ALL');
      expect(await page.evaluate(() => (window as unknown as { cu?: number }).cu), 'chưa tải lại trang').toBe(1);

      await member.goto(`/groups/${id}`);
      await openPicker(member);
      await level(member, PICKER).selectOption('OFF');
      await saved(member, PICKER);
      await expect(picker(member)).not.toContainText(WARNING);

      // Lên phó nhóm thì cũng được nhắc.
      const { id: memberId } = await get(member, '/me');
      await send(page, 'patch', `/groups/${id}/members/${memberId}`, { role: 'DEPUTY' });
      await member.reload();
      await openPicker(member);
      await expect(level(member, PICKER)).toHaveValue('OFF');
      await expect(picker(member)).toContainText(WARNING);
      await member.context().close();
    });

    test('đang tắt loại Hội nhóm: trang nhóm nói rõ, bật lại được ngay tại chỗ; mức "Chỉ hiện trong ứng dụng" cũng được nhắc', async ({
      page,
    }) => {
      await login(page);
      const { id, name } = await makeGroup(page);
      await send(page, 'patch', '/me/notification-settings', { category: 'GROUP', level: 'OFF' });
      await page.goto(`/groups/${id}`);
      await openPicker(page);
      const off = picker(page).getByText(
        'Bạn đang tắt thông báo Hội nhóm, nên không được báo về bài mới và việc của nhóm này.',
      );
      await expect(off).toBeVisible();
      const on = picker(page).getByRole('button', { name: 'Bật lại thông báo Hội nhóm' });
      await page.route('**/api/me/notification-settings', (r) => r.abort());
      await on.click();
      await expect(picker(page).getByRole('alert')).toContainText('Không kết nối được máy chủ.');
      await expect(off).toBeVisible();
      await page.unroute('**/api/me/notification-settings');
      await on.focus();
      await page.keyboard.press('Enter');
      await expect(off).toHaveCount(0);
      await expect(level(page, PICKER), 'nút biến mất thì tiêu điểm về ô chọn').toBeFocused();
      await expect.poll(async () => (await get(page, '/me/notification-settings')).levels.GROUP).toBe('PUSH');

      await page.goto(PATH);
      const text = 'Bài mới của nhóm sẽ không báo ra màn hình';
      const note = setting(page, name).getByText(text);
      await level(page, name).selectOption('ALL');
      await expect(note).toHaveCount(0);
      await level(page, CATEGORIES.GROUP).selectOption('APP');
      await saved(page, CATEGORIES.GROUP);
      await expect(note).toBeVisible();
      await page.goto(`/groups/${id}`);
      await openPicker(page);
      await expect(setting(page, PICKER)).toContainText(text);
    });

    test('đang lưu mà đóng hộp: vẫn lưu; hỏng thì báo nổi, mở lại thấy mức cũ', async ({ page }) => {
      await login(page);
      const { id, name } = await makeGroup(page);
      await page.goto(`/groups/${id}`);
      const release: (() => void)[] = [];
      await page.route(`**/api/groups/${id}/notify`, async (r) => {
        await new Promise<void>((go) => release.push(go));
        await (release.length === 1 ? r.continue() : r.abort());
      });
      for (const [to, after] of [
        ['ALL', 'ALL'],
        ['OFF', 'ALL'],
      ]) {
        await openPicker(page);
        await level(page, PICKER).selectOption(to);
        await expect(setting(page, PICKER).getByRole('status')).toHaveText('Đang lưu…');
        await closePicker(page);
        await expect(picker(page)).toHaveCount(0);
        release.at(-1)!();
        if (to === 'OFF')
          await expect(page.getByTestId('notice')).toContainText(
            `Chưa lưu được “${name}”. Không kết nối được máy chủ.`,
          );
        await expect.poll(async () => (await get(page, `/groups/${id}`)).myNotify, 'mức trên máy chủ').toBe(after);
        await openPicker(page);
        await expect(level(page, PICKER)).toHaveValue(after);
        await closePicker(page);
      }
    });

    test('ở trang nhóm vừa bị mời ra hoặc vừa giải tán: báo một lần, trang theo tình trạng thật, vào lại thì sạch lỗi', async ({
      page,
      browser,
    }) => {
      await login(page);
      const leader = await openAs(browser, FRIEND);
      const { id, name } = await makeGroup(leader, [page]);
      const notice = page.getByTestId('notice');
      const failed = page.getByText('Bạn cần là thành viên của nhóm.');
      await page.goto(`/groups/${id}`);
      await openPicker(page);
      await send(leader, 'delete', `/groups/${id}/members/${(await get(page, '/me')).id}`, { status: 'ACTIVE' });
      // Giữ lượt tải lại nhóm để thấy trang lúc đã bị từ chối mà chưa cập nhật.
      let go = () => {};
      const held = new Promise<void>((r) => (go = r));
      await page.route(`**/api/groups/${id}`, async (r) => {
        await held;
        await r.continue();
      });
      const refused = page.waitForResponse((r) => r.url().endsWith(`/groups/${id}/notify`));
      await level(page, PICKER).selectOption('ALL');
      expect((await refused).status()).toBe(403);
      await page.waitForTimeout(300);
      await expect(picker(page).getByRole('alert')).toHaveCount(0);
      await expect(picker(page)).not.toContainText('Đã lưu');
      go();
      await expect(notice).toContainText(`Chưa lưu được “${name}”. Bạn cần là thành viên của nhóm.`);
      await expect(failed).toHaveCount(1);
      await expect(picker(page)).toHaveCount(0);
      await main(page).getByRole('button', { name: 'Vào nhóm' }).click();
      await expect(main(page).getByRole('button', { name: 'Mời bạn bè' })).toBeVisible();
      await expect(picker(page), 'vào lại thì hộp không tự bật lên').toHaveCount(0);
      await openPicker(page);
      await expect(level(page, PICKER)).toHaveValue('RELATED');
      await expect(picker(page).getByRole('alert')).toHaveCount(0);

      await send(leader, 'delete', `/groups/${id}`, { name });
      await level(page, PICKER).selectOption('ALL');
      await expect(notice).toContainText(`Chưa lưu được “${name}”. Không tìm thấy nhóm này.`);
      await expect(picker(page)).toHaveCount(0);
      await expect(main(page).getByRole('link', { name: 'Về trang Hội nhóm' })).toBeVisible();
      await expect(main(page).getByRole('heading', { level: 1, name })).toHaveCount(0);
      await leader.context().close();
    });

    test('"Mọi bài mới": hai bài khi chưa đọc là một dòng "có 2 bài mới", bấm vào tới nhóm', async ({
      page,
      browser,
    }) => {
      await login(page);
      const member = await openAs(browser, FRIEND);
      const { id, name } = await makeGroup(page, [member]);
      await page.goto(`/groups/${id}`);
      await openPicker(page);
      await level(page, PICKER).selectOption('ALL');
      await saved(page, PICKER);
      await page.goto('/notifications');
      const line = main(page).getByTestId('notification-item').filter({ hasText: name });
      await send(member, 'post', `/groups/${id}/posts`, { topic: 'LIFE', body: 'Bài một' });
      await expect(line).toHaveCount(1);
      await send(member, 'post', `/groups/${id}/posts`, { topic: 'LIFE', body: 'Bài hai' });
      await expect(line).toContainText('có 2 bài mới');
      await expect(line).toHaveCount(1);
      await line.click();
      await expect(page).toHaveURL(new RegExp(`/groups/${id}$`));
      await member.context().close();
    });

    test('người ngoài, đang xin vào, được mời: không có ô chọn; rời rồi vào lại thì về mặc định', async ({
      page,
      browser,
    }) => {
      await login(page);
      const leader = await openAs(browser, FRIEND);
      const { id } = await makeGroup(leader);
      const none = async () => {
        await main(page).getByRole('button', { name: 'Tùy chọn cho hội nhóm' }).click();
        await expect(page.getByRole('menuitem', { name: 'Báo cáo' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Thông báo của nhóm' })).toHaveCount(0);
        await page.keyboard.press('Escape');
      };
      await page.goto(`/groups/${id}`);
      await none();
      await send(leader, 'post', `/groups/${id}/invites`, { userId: (await get(page, '/me')).id });
      await page.reload();
      await expect(main(page).getByText('Bạn được mời vào nhóm này.')).toBeVisible();
      await none();
      const join = main(page).getByRole('button', { name: 'Vào nhóm' });
      await join.click();
      await expect(join).toHaveCount(0);
      await openPicker(page);
      await level(page, PICKER).selectOption('ALL');
      await saved(page, PICKER);
      await closePicker(page);
      await page.getByRole('button', { name: 'Tùy chọn cho hội nhóm' }).click();
      await page.getByRole('menuitem', { name: 'Rời nhóm' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Rời nhóm' }).click();
      await expect(join).toBeVisible();
      await none();
      await join.click();
      await expect(join).toHaveCount(0);
      await openPicker(page);
      await expect(level(page, PICKER)).toHaveValue('RELATED');

      await send(leader, 'patch', `/groups/${id}`, { visibility: 'PRIVATE' });
      await send(page, 'delete', `/groups/${id}/join`, { status: 'ACTIVE' });
      await send(page, 'post', `/groups/${id}/join`);
      await page.reload();
      await expect(main(page).getByText('đang chờ trưởng hoặc phó nhóm duyệt')).toBeVisible();
      await none();
      await leader.context().close();
    });

    test('nhóm vừa bị giải tán hoặc mình vừa bị mời ra: báo lý do, nhóm biến khỏi danh sách', async ({
      page,
      browser,
    }) => {
      await login(page);
      const leader = await openAs(browser, FRIEND);
      const gone = await makeGroup(leader, [page], `Nhóm giải tán ${Date.now()}`);
      const out = await makeGroup(leader, [page], `Nhóm mời ra ${Date.now()}`);
      await page.goto(PATH);
      await expect(level(page, out.name)).toBeVisible();
      await send(leader, 'delete', `/groups/${gone.id}`, { name: gone.name });
      await send(leader, 'delete', `/groups/${out.id}/members/${(await get(page, '/me')).id}`, { status: 'ACTIVE' });
      for (const [g, reason] of [
        [gone, 'Không tìm thấy nhóm này.'],
        [out, 'Bạn cần là thành viên của nhóm.'],
      ] as const) {
        await level(page, g.name).selectOption('ALL');
        await expect(page.getByTestId('notice')).toContainText(`Chưa lưu được “${g.name}”. ${reason}`);
        await expect(level(page, g.name)).toHaveCount(0);
      }
      await leader.context().close();
    });

    test('chưa vào nhóm nào: có lời giải thích và lối tới Hội nhóm; 30 nhóm tên dài vẫn đọc và bấm được', async ({
      page,
    }) => {
      await login(page);
      const real = await get(page, '/me/notification-settings');
      let groups: object[] = [];
      await page.route('**/api/me/notification-settings', (r) => r.fulfill({ json: { ...real, groups } }));
      await page.goto(PATH);
      await expect(main(page)).toContainText('Bạn chưa vào hội nhóm nào.');
      await expect(main(page).getByRole('link', { name: 'Xem các hội nhóm' })).toHaveAttribute('href', '/groups');

      const name = (i: number) => `${i} ${'Câulạcbộ'.repeat(12)}`.slice(0, 100);
      groups = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, name: name(i), level: 'OFF', isManager: true }));
      await page.reload();
      await expect(level(page, name(29))).toBeVisible();
      const bad = await main(page)
        .getByTestId('setting')
        .evaluateAll(
          (els) =>
            els.filter((e) => {
              const s = e.querySelector('select')!.getBoundingClientRect();
              return (
                s.height < 44 ||
                s.right > innerWidth ||
                [...e.querySelectorAll('*')].some(
                  (c) =>
                    c.scrollWidth > c.clientWidth + 1 &&
                    getComputedStyle(c).display !== 'inline' &&
                    c.tagName !== 'SELECT',
                )
              );
            }).length,
        );
      expect(bad).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  });

test.describe('giờ yên lặng', () => {
  const on = (page: Page) => main(page).getByRole('switch', { name: 'Bật giờ yên lặng' });
  const box = (page: Page) => page.getByTestId('quiet-hours');
  const from = (page: Page) => page.getByLabel('Từ', { exact: true });
  const to = (page: Page) => page.getByLabel('Đến', { exact: true });
  const done = (page: Page) => expect(box(page).getByRole('status')).toHaveText('Đã lưu');
  const hours = async (page: Page) => {
    const { quietFrom, quietTo } = await get(page, '/me');
    return [quietFrom, quietTo];
  };
  const MISSING = 'Chưa lưu. Hãy điền đủ hai giờ, hoặc tắt giờ yên lặng.';
  const SAME = 'Chưa lưu. Giờ bắt đầu và giờ kết thúc phải khác nhau.';

  test('bật thì có sẵn 22:00 và 06:00; xóa một ô hay trùng giờ thì báo, chưa lưu; tắt là tắt; tải lại sau mỗi bước', async ({
    page,
  }) => {
    await login(page);
    await page.goto(PATH);
    await expect(on(page)).not.toBeChecked();
    await expect(from(page)).toHaveCount(0);
    await expect(box(page)).toContainText(
      'Trong giờ này không có gì báo ra màn hình. Nhắc hạn nộp sẽ báo khi hết giờ, trừ khi lúc đó đã quá hạn.',
    );
    await on(page).click();
    await expect(on(page)).toBeChecked();
    await done(page);
    await page.reload();
    await expect(on(page)).toBeChecked();
    await expect(from(page)).toHaveValue('22:00');
    await expect(to(page)).toHaveValue('06:00');

    await to(page).fill('');
    await to(page).blur();
    await expect(box(page).getByRole('alert')).toHaveText(MISSING);
    await expect(to(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(from(page)).toHaveAttribute('aria-invalid', 'false');
    expect(await hours(page)).toEqual(['22:00', '06:00']);
    await page.reload();
    await expect(to(page)).toHaveValue('06:00');

    await to(page).fill('22:00');
    await to(page).press('Enter');
    await expect(box(page).getByRole('alert')).toHaveText(SAME);
    expect(await hours(page)).toEqual(['22:00', '06:00']);
    // Sang ô kia sửa tiếp thì lưu được.
    await from(page).fill('21:30');
    await from(page).blur();
    await done(page);
    await expect(box(page).getByRole('alert')).toHaveCount(0);
    await page.reload();
    await expect(from(page)).toHaveValue('21:30');
    await expect(to(page)).toHaveValue('22:00');

    await on(page).click();
    await expect(on(page)).not.toBeChecked();
    await done(page);
    await page.reload();
    await expect(on(page)).not.toBeChecked();
    expect(await hours(page)).toEqual([null, null]);
  });

  test('gõ từng số thì chưa gửi, rời ô mới gửi; giờ đặt từ trước khi cập nhật vẫn bật, đúng giờ cũ', async ({
    page,
  }) => {
    await login(page);
    await send(page, 'patch', '/me/settings', { quietFrom: '23:15', quietTo: '05:45' });
    await page.goto(PATH);
    await expect(on(page)).toBeChecked();
    await expect(from(page)).toHaveValue('23:15');
    await expect(to(page)).toHaveValue('05:45');
    let sent = 0;
    page.on('request', (r) => void (sent += +(r.method() === 'PATCH')));
    await from(page).fill('02:15');
    await from(page).fill('22:15');
    await page.waitForTimeout(300);
    expect(sent).toBe(0);
    await from(page).blur();
    await done(page);
    expect(sent).toBe(1);
    expect(await hours(page)).toEqual(['22:15', '05:45']);
  });

  test('đang gõ dở mà quay lại: đủ giờ thì được lưu luôn; còn thiếu thì mở lại vẫn thấy phần đã gõ kèm lời nhắc', async ({
    page,
  }) => {
    await login(page);
    await send(page, 'patch', '/me/settings', { quietFrom: '22:00', quietTo: '06:00' });
    await page.goto('/settings');
    await row(page).click();
    await from(page).fill('21:00');
    await page.goBack();
    await expect(from(page)).toHaveCount(0);
    await expect.poll(() => hours(page)).toEqual(['21:00', '06:00']);

    await row(page).click();
    await expect(from(page)).toHaveValue('21:00');
    await from(page).fill('20:00');
    await to(page).fill('');
    await page.goBack();
    await expect(from(page)).toHaveCount(0);
    await row(page).click();
    await expect(from(page)).toHaveValue('20:00');
    await expect(to(page)).toHaveValue('');
    await expect(box(page).getByRole('alert')).toHaveText(MISSING);
    // Rời ô "Từ" lúc hai giờ còn đúng nên 20:00 đã lưu.
    expect(await hours(page)).toEqual(['20:00', '06:00']);
    await to(page).fill('07:00');
    await to(page).press('Enter');
    await done(page);
    expect(await hours(page)).toEqual(['20:00', '07:00']);
  });

  test('bật mà mạng hỏng: trở về tắt, báo lỗi tại chỗ', async ({ page }) => {
    await login(page);
    await page.goto(PATH);
    await page.route('**/api/me/settings', (r) => r.abort());
    await on(page).click();
    await expect(box(page).getByRole('alert')).toContainText('Không kết nối được máy chủ.');
    await expect(on(page)).not.toBeChecked();
  });
});

for (const size of ['normal', 'xlarge'])
  test(`câu báo nổi không che nút "+", cỡ chữ ${size}`, async ({ page }) => {
    await login(page);
    await page.addInitScript((s) => localStorage.setItem('utt-font-size', s), size);
    await page.goto('/settings/privacy');
    await page.route('**/api/me/settings', async (r) => {
      await new Promise((ok) => setTimeout(ok, 1500));
      await r.fulfill(BUSY);
    });
    await page.getByLabel('Ai được nhắn tin cho bạn').selectOption('NOBODY');
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Chợ' }).click();
    const notice = page.getByTestId('notice');
    await expect(notice).toBeVisible();
    const plus = page.getByRole('button', { name: 'Đăng tin bán' });
    await expect(plus).toBeVisible();
    const [n, p] = [(await notice.boundingBox())!, (await plus.boundingBox())!];
    expect(n.y + n.height).toBeLessThanOrEqual(p.y);
    await expect(notice).toBeInViewport({ ratio: 1 });
  });

test('gói đẩy: hai tin của một người còn một thông báo, tới tin sau vẫn kêu; loại khác không gộp; bấm vào mở đúng chỗ', async ({
  page,
  context,
}) => {
  await login(page);
  await context.grantPermissions(['notifications']);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  // Bắt lấy thứ sẽ hiện ra: trình duyệt thử không có khay thông báo.
  await worker.evaluate(() => {
    const w = self as unknown as { shown: object[]; opened: string[]; registration: ServiceWorkerRegistration };
    w.shown = [];
    w.opened = [];
    w.registration.showNotification = async (title, options) => void w.shown.push({ title, ...options });
    const clients = (self as unknown as { clients: { matchAll: unknown; openWindow: unknown } }).clients;
    clients.matchAll = async () => [];
    clients.openWindow = async (url: string) => void w.opened.push(url);
  });
  const cdp = await context.newCDPSession(page);
  const registered = new Promise<{ registrationId: string }>((ok) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && ok(e.registrations[0])),
  );
  await cdp.send('ServiceWorker.enable');
  const { registrationId } = await registered;
  const push = (data: object) =>
    cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(page.url()).origin,
      registrationId,
      data: JSON.stringify(data),
    });
  const dm = { title: 'Minh An vừa nhắn cho bạn', body: '', url: '/chat/abc', type: 'message.new', tag: 'dm-abc' };
  await push(dm);
  await push(dm);
  await push({ title: 'Có bình luận', body: 'Bài của bạn', url: '/?post=1', notificationId: 'n1' });
  const shown = () => worker.evaluate(() => (self as unknown as { shown: object[] }).shown);
  await expect.poll(async () => (await shown()).length).toBe(3);
  expect(await shown()).toEqual([
    { title: dm.title, body: '', tag: 'dm-abc', renotify: true, data: { url: '/chat/abc' } },
    { title: dm.title, body: '', tag: 'dm-abc', renotify: true, data: { url: '/chat/abc' } },
    { title: 'Có bình luận', body: 'Bài của bạn', tag: 'n1', renotify: false, data: { url: '/?post=1' } },
  ]);
  const opened = await worker.evaluate(async () => {
    const w = self as unknown as { opened: string[] };
    const click = new Event('notificationclick') as Event & { notification: object; waitUntil: (p: unknown) => void };
    const work: unknown[] = [];
    click.notification = { close: () => undefined, data: { url: '/chat/abc' } };
    click.waitUntil = (p) => void work.push(p);
    self.dispatchEvent(click);
    await Promise.all(work);
    return w.opened;
  });
  expect(opened.map((u) => new URL(u).pathname)).toEqual(['/chat/abc']);
});
