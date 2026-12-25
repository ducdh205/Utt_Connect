import { expect, test, type Browser, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const T = '2026-12-01T01:00:00.000Z';
const [ME, THEM] = ['sv38@demo.test', 'sv39@demo.test'];

interface User {
  id: string;
  name: string;
}
const whoami = async (page: Page) => (await (await page.request.get('/api/me')).json()) as User;

async function call<T = { id: string }>(page: Page, path: string, data: object = {}): Promise<T> {
  const res = await page.request.post(`/api${path}`, { data });
  expect(res.ok(), `${path} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

/** `page` là mình, trả về trang của người kia. Hai người không chặn nhau. */
async function pair(page: Page, browser: Browser) {
  await loginDemo(page, ME);
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const them = await ctx.newPage();
  await loginDemo(them, THEM);
  const [me, other] = [await whoami(page), await whoami(them)];
  await page.request.delete(`/api/blocks/${other.id}`);
  await them.request.delete(`/api/blocks/${me.id}`);
  return { them, me, other };
}

const post = (page: Page, text: string) => page.getByTestId('post').filter({ hasText: text });
const dialog = (page: Page, u: User, un = false) =>
  page.getByRole('dialog', { name: `${un ? 'Bỏ chặn' : 'Chặn'} ${u.name}?` });
const notice = (page: Page) => page.getByTestId('notice');
const done = (u: User) => `Đã chặn ${u.name}. Muốn bỏ chặn, vào Cài đặt, mục Người đã chặn.`;

/** Mở hộp hỏi từ menu "⋯" nằm trong `scope`. */
async function ask(page: Page, scope: ReturnType<Page['locator']> | Page, noun: string, u: User) {
  await scope.getByRole('button', { name: `Tùy chọn cho ${noun}` }).click();
  await page.getByRole('menuitem', { name: `Chặn ${u.name}` }).click();
}
const agree = (page: Page, u: User) => dialog(page, u).getByRole('button', { name: 'Chặn', exact: true }).click();

/** Rời thẻ trình duyệt rồi quay lại: mọi thứ đang mở được tải lại. */
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

/** Quay lại lúc mất mạng, chờ tới khi lượt tải lại hỏng hẳn (kể cả lần tự thử lại sau 1 giây). */
async function comeBackOffline(page: Page) {
  await page.context().setOffline(true);
  const failed = page.waitForEvent('requestfailed');
  await comeBack(page);
  await failed;
  await page.waitForTimeout(2000);
}

const LINE_1 =
  'Hai bên sẽ không thấy bài, bình luận, hồ sơ của nhau và không nhắn riêng được. Trong lớp học thì vẫn thấy nhau.';
const LINE_2 = 'Nếu người này quản lý một nhóm bạn tham gia, họ vẫn thấy bài của bạn trong nhóm đó.';

test.use({ isMobile: false, hasTouch: false });

for (const width of [375, 1280])
  test.describe(`chặn và bỏ chặn ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('từ bảng tin: hộp đủ hai dòng, Hủy không đổi gì; đồng ý thì mọi bài và bình luận biến mất ngay; bỏ chặn thì hiện lại', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const tag = `chan-${Date.now()}`;
      const mine = await call(page, '/posts', { topic: 'LIFE', body: `${tag} của mình` });
      await call(page, `/posts/${mine.id}/comments`, { body: `${tag} mình bình luận` });
      await call(them, `/posts/${mine.id}/comments`, { body: `${tag} họ bình luận` });
      for (const n of [1, 2]) await call(them, '/posts', { topic: 'LIFE', body: `${tag} của họ ${n}` });
      let loads = 0;
      await page.goto('/');
      page.on('domcontentloaded', () => void loads++);
      const [own, first, second] = [`của mình`, `của họ 1`, `của họ 2`].map((t) => post(page, `${tag} ${t}`));
      await expect(first).toBeVisible();
      await own
        .getByRole('button', { name: /bình luận$/ })
        .first()
        .click();
      const comments = own.getByTestId('comment');
      await expect(comments).toHaveCount(2);
      await own.getByLabel('Viết bình luận').fill('chữ đang gõ');

      await ask(page, first, 'bài viết', other);
      await expect(dialog(page, other)).toContainText(LINE_1);
      await expect(dialog(page, other)).toContainText(
        `${LINE_2} Muốn báo cáo bài viết này thì hãy báo cáo trước khi chặn.`,
      );
      await dialog(page, other).getByRole('button', { name: 'Hủy' }).click();
      await expect(first.getByRole('button', { name: 'Tùy chọn cho bài viết' })).toBeFocused();
      expect(await (await page.request.get('/api/blocks')).json()).toEqual({ items: [] });

      await ask(page, first, 'bài viết', other);
      await agree(page, other);
      await expect(notice(page)).toContainText(done(other));
      await expect(first).toHaveCount(0);
      await expect(second).toHaveCount(0);
      await expect(comments).toHaveCount(1);
      await expect(own.getByTestId('comment-count')).toHaveText('1');
      await expect(own.getByLabel('Viết bình luận')).toHaveValue('chữ đang gõ');
      await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);

      await page.goto('/settings/blocked');
      loads = 0;
      const row = page.getByTestId('blocked-user').filter({ hasText: other.name });
      await expect(row).toContainText(/Chặn ngày \d\d\/\d\d\/\d{4}/);
      await row.getByRole('button', { name: `Báo cáo ${other.name}` }).click();
      const report = page.getByRole('dialog', { name: `Báo cáo ${other.name}` });
      await report.getByLabel('Lý do báo cáo').fill('Nhắn tin quấy rối');
      await report.getByRole('button', { name: 'Gửi báo cáo' }).click();
      // Chạy lại trên cùng dữ liệu thì báo cáo lần trước còn chờ.
      await expect(
        notice(page)
          .getByText('Đã gửi báo cáo. Cảm ơn bạn.')
          .or(report.getByText('Bạn đã báo cáo nội dung này và báo cáo đang chờ xử lý.')),
      ).toBeVisible();
      if (await report.isVisible()) await report.getByRole('button', { name: 'Hủy' }).click();

      const unblock = row.getByRole('button', { name: `Bỏ chặn ${other.name}` });
      await unblock.click();
      await expect(dialog(page, other, true)).toContainText(
        'Hai bên sẽ lại thấy bài của nhau, trừ khi người đó cũng đang chặn bạn.',
      );
      await dialog(page, other, true).getByRole('button', { name: 'Hủy' }).click();
      await expect(unblock).toBeFocused();
      await unblock.click();
      await dialog(page, other, true).getByRole('button', { name: 'Bỏ chặn' }).click();
      await expect(row).toHaveCount(0);
      await expect(page.getByText('Bạn chưa chặn ai.')).toBeVisible();
      await page.getByRole('link', { name: 'Bảng tin' }).first().click();
      await expect(first).toBeVisible();
      expect(loads, 'không tải lại trang').toBe(0);
      await them.context().close();
    });

    test('đi qua nhiều trang rồi mới chặn: quay lại trang nào cũng không thoáng thấy người đó', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const tag = `quay-lai-${Date.now()}`;
      await call(them, '/posts', { topic: 'LIFE', body: tag });
      const { id: listing } = await call(them, '/market/listings', { title: tag, price: 1000, category: 'Khác' });
      const nav = (name: string) => page.getByRole('link', { name, exact: true }).first();
      try {
        await page.goto('/market');
        await expect(page.getByTestId('listing').filter({ hasText: tag }).first()).toBeVisible();
        await nav('Bảng tin').click();
        await expect(post(page, tag)).toBeVisible();
        await post(page, tag).getByRole('link', { name: other.name }).last().click();
        await expect(page.getByRole('heading', { name: other.name })).toBeVisible();
        const head = page.getByRole('button', { name: 'Tùy chọn cho người dùng' });
        await head.click();
        await page.getByRole('menuitem', { name: `Chặn ${other.name}` }).click();
        await expect(dialog(page, other)).toContainText(LINE_2);
        await expect(dialog(page, other)).not.toContainText('Muốn báo cáo');
        await agree(page, other);
        await expect(page.getByText('Bạn đã chặn người này.')).toBeVisible();
        await expect(page.getByTestId('post')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Nhắn tin' })).toHaveCount(0);

        for (const api of ['**/api/feed?**', '**/api/market/listings?**'])
          await page.route(api, async (r) => {
            await new Promise((ok) => setTimeout(ok, 700));
            await r.continue();
          });
        await nav('Bảng tin').click();
        await expect(page.getByText('Đang tải bảng tin…')).toBeAttached();
        expect(await post(page, tag).count()).toBe(0);
        await expect(page.getByTestId('post').first()).toBeVisible();
        await expect(post(page, tag)).toHaveCount(0);
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.request.delete(`/api/market/listings/${listing}`);
        await them.context().close();
      }
    });

    test('từ bình luận, tin bán và tin nhắn: câu nhắc đổi theo chỗ mở, chỗ đang mở đổi theo ngay', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const tag = `cho-mo-${Date.now()}`;
      const mine = await call(page, '/posts', { topic: 'LIFE', body: tag });
      await call(them, `/posts/${mine.id}/comments`, { body: `${tag} họ viết` });
      const { id: listing } = await call(them, '/market/listings', { title: tag, price: 1000, category: 'Khác' });
      const conv = await call(them, `/conversations/direct`, { userId: (await whoami(page)).id });
      await call(them, `/conversations/${conv.id}/messages`, { body: tag, clientId: crypto.randomUUID() });
      const report = (noun: string) => `Muốn báo cáo ${noun} này thì hãy báo cáo trước khi chặn.`;
      try {
        await page.goto(`/?post=${mine.id}`);
        const comment = page.getByTestId('focused-post').getByTestId('comment').filter({ hasText: 'họ viết' });
        await ask(page, comment, 'bình luận', other);
        await expect(dialog(page, other)).toContainText(report('bình luận'));
        await agree(page, other);
        await expect(comment).toHaveCount(0);
        await page.request.delete(`/api/blocks/${other.id}`);

        await page.goto(`/market/${listing}`);
        await ask(page, page.getByRole('main'), 'tin bán', other);
        await expect(dialog(page, other)).toContainText(report('tin bán'));
        await agree(page, other);
        await expect(notice(page)).toContainText(done(other));
        await expect(page).toHaveURL(/\/market$/);
        await expect(page.getByTestId('listing').filter({ hasText: tag })).toHaveCount(0);
        await page.request.delete(`/api/blocks/${other.id}`);

        await page.goto(`/chat/${conv.id}`);
        await ask(page, page.getByTestId('message').filter({ hasText: tag }), 'tin nhắn', other);
        await expect(dialog(page, other)).toContainText(LINE_2);
        await expect(dialog(page, other)).not.toContainText('Muốn báo cáo');
        await agree(page, other);
        await expect(notice(page)).toContainText(done(other));
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.request.delete(`/api/market/listings/${listing}`);
        await them.context().close();
      }
    });

    test('bài mở từ thông báo và trang cá nhân: chặn từ thẻ bài thì cả trang báo không còn xem được', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const { id } = await call(them, '/posts', { topic: 'LIFE', body: `mo-thang-${Date.now()}` });
      try {
        for (const [path, gone] of [
          [`/?post=${id}`, 'Bài viết này không còn nữa.'],
          [`/u/${other.id}`, 'Bạn đã chặn người này.'],
        ]) {
          await page.goto(path);
          await ask(page, page.getByTestId('post').first(), 'bài viết', other);
          await agree(page, other);
          await expect(page.getByRole('main').getByText(gone)).toBeVisible();
          await expect(page.getByRole('main').getByText(other.name)).toHaveCount(0);
          await expect(notice(page)).toContainText(done(other));
          await page.request.delete(`/api/blocks/${other.id}`);
        }
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('đoạn chat riêng với người mình chặn: thay ô nhập bằng câu báo; bỏ chặn thì ô nhập và chữ gõ dở trở lại; người kia không biết', async ({
      page,
      browser,
    }) => {
      const { them, me, other } = await pair(page, browser);
      const conv = await call(them, '/conversations/direct', { userId: me.id });
      const tag = `chat-chan-${Date.now()}`;
      await call(them, `/conversations/${conv.id}/messages`, { body: tag, clientId: crypto.randomUUID() });
      const note = page.getByTestId('blocked-note');
      const input = page.getByLabel('Nhập tin nhắn');
      try {
        if (width === 1280) {
          // Cửa sổ chat nhỏ, mở từ trang cá nhân.
          await page.goto(`/u/${other.id}`);
          await page.getByRole('button', { name: 'Nhắn tin' }).click();
        } else await page.goto(`/chat/${conv.id}`);
        await input.fill('chữ đang gõ');
        const message = page.getByTestId('message').filter({ hasText: tag });
        await message.hover();
        await ask(page, message, 'tin nhắn', other);
        await agree(page, other);
        await expect(note).toContainText('Bạn đã chặn người này. Muốn nhắn tiếp thì bỏ chặn.');
        await expect(input).toHaveCount(0);
        await expect(message, 'tin cũ vẫn đọc được').toBeVisible();
        await message.getByRole('button', { name: 'Tùy chọn cho tin nhắn' }).click();
        await expect(page.getByRole('menuitem', { name: 'Báo cáo' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Trả lời' })).toHaveCount(0);
        await expect(page.getByRole('menuitem', { name: /^Chặn/ }), 'đã chặn rồi').toHaveCount(0);
        await page.keyboard.press('Escape');

        await them.goto(`/chat/${conv.id}`);
        await expect(them.getByLabel('Nhập tin nhắn')).toBeVisible();
        await them.waitForLoadState('networkidle');
        await expect(them.getByTestId('blocked-note')).toHaveCount(0);

        const link = note.getByRole('link', { name: 'Mở Người đã chặn' });
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await link.click();
        await page.getByRole('button', { name: `Bỏ chặn ${other.name}` }).click();
        await dialog(page, other, true).getByRole('button', { name: 'Bỏ chặn' }).click();
        await expect(page.getByText('Bạn chưa chặn ai.')).toBeVisible();
        if (width === 375) await page.goBack();
        await expect(input).toHaveValue('chữ đang gõ');
        await expect(note).toHaveCount(0);

        await call(page, '/blocks', { userId: other.id });
        await page.route('**/api/blocks', (r) =>
          r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } }),
        );
        await page.goto(`/chat/${conv.id}`);
        await page.waitForLoadState('networkidle');
        await expect(input, 'chưa biết có chặn không thì để nguyên ô nhập').toBeVisible();
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('sửa tin cũ trong đoạn chat riêng: người chặn không còn mục Sửa, vẫn thu hồi được; người bị chặn bấm Lưu thì báo lỗi, chữ còn nguyên', async ({
      page,
      browser,
    }) => {
      const { them, me, other } = await pair(page, browser);
      const conv = await call(them, '/conversations/direct', { userId: me.id });
      const tag = `sua-chan-${Date.now()}`;
      const say = (who: Page, body: string) =>
        call(who, `/conversations/${conv.id}/messages`, { body, clientId: crypto.randomUUID() });
      await say(page, `${tag} của mình`);
      await say(them, `${tag} của họ`);
      const item = (who: Page, name: string) => who.getByRole('menuitem', { name, exact: true });
      const menu = (who: Page, text: string) =>
        who
          .getByTestId('message')
          .filter({ hasText: text })
          .getByRole('button', { name: 'Tùy chọn cho tin nhắn của bạn' });
      try {
        await them.goto(`/chat/${conv.id}`);
        await menu(them, `${tag} của họ`).click();
        await item(them, 'Sửa').click();
        await call(page, '/blocks', { userId: other.id });
        const box = them.getByLabel('Sửa tin nhắn');
        await box.fill('chữ mới');
        await them.getByRole('button', { name: 'Lưu', exact: true }).click();
        await expect(them.getByText('Bạn không thể nhắn tin cho người này.')).toBeVisible();
        await expect(box).toHaveValue('chữ mới');

        await page.goto(`/chat/${conv.id}`);
        await expect(page.getByTestId('blocked-note')).toBeVisible();
        await expect(page.getByTestId('message').filter({ hasText: `${tag} của họ` })).toBeVisible();
        await menu(page, `${tag} của mình`).click();
        await expect(item(page, 'Thu hồi')).toBeVisible();
        await expect(item(page, 'Sửa')).toHaveCount(0);
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('câu hỏi mở từ thông báo mà người hỏi vừa chặn mình: nội dung cũ mất, câu trả lời đang gõ còn nguyên', async ({
      page,
      browser,
    }) => {
      const { them, me } = await pair(page, browser);
      const { items } = (await (await page.request.get('/api/sections')).json()) as {
        items: { course: { id: string } }[];
      };
      const courseId = items[0].course.id;
      const title = `Hỏi rồi chặn ${Date.now()}`;
      const q = await call(them, `/courses/${courseId}/questions`, { title, body: 'nội dung câu hỏi cũ' });
      await call(them, `/questions/${q.id}/answers`, { body: 'câu trả lời cũ' });
      const main = page.getByRole('main');
      const box = page.getByLabel('Câu trả lời của bạn');
      const reload = async () => {
        const again = page.waitForResponse(`**/api/questions/${q.id}`);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
        await again;
      };
      const gone = async () => {
        await expect(main.getByText('Không tìm thấy câu hỏi này.')).toHaveCount(1);
        for (const text of [title, 'nội dung câu hỏi cũ', 'câu trả lời cũ'])
          await expect(main.getByText(text)).toHaveCount(0);
      };
      try {
        await page.goto(`/courses/${courseId}?tab=qa&q=${q.id}`);
        await expect(main.getByText('câu trả lời cũ')).toBeVisible();
        await box.fill('đang gõ dở');
        await call(them, '/blocks', { userId: me.id });
        await reload();
        await gone();
        await expect(box).toHaveValue('đang gõ dở');

        await them.request.delete(`/api/blocks/${me.id}`);
        await reload();
        await expect(main.getByText('câu trả lời cũ')).toBeVisible();
        await expect(box).toHaveValue('đang gõ dở');
        await box.fill('');
        // Đang đóng câu hỏi lúc bị chặn: vẫn phải nói lý do, không để lại thẻ trống.
        await page.getByRole('button', { name: title }).click();
        await call(them, '/blocks', { userId: me.id });
        await reload();
        await gone();
        await expect(main.getByText('Không tìm thấy câu hỏi này.')).toBeVisible();
        await expect(box).toHaveCount(0);
      } finally {
        await them.request.delete(`/api/blocks/${me.id}`);
        await them.context().close();
      }
    });

    /** Các lối vào nội dung của người kia. `lost`: lời báo khi không còn được xem. */
    const PLACES = [
      'câu hỏi mở theo link',
      'câu hỏi mở từ danh sách',
      'bài mở từ thông báo',
      'bình luận trên bảng tin',
    ];
    async function openPlace(page: Page, them: Page, place: string) {
      const tag = `loi-vao-${Date.now()}`;
      if (place.startsWith('câu hỏi')) {
        const { items } = await (await page.request.get('/api/sections')).json();
        const path = `/courses/${items[0].course.id}`;
        const q = await call(them, `${path}/questions`, { title: `${tag} hỏi`, body: `${tag} nội dung` });
        await call(them, `/questions/${q.id}/answers`, { body: `${tag} trả lời` });
        const main = page.getByRole('main');
        if (place.endsWith('link')) await page.goto(`${path}?tab=qa&q=${q.id}`);
        else {
          await page.goto(`${path}?tab=qa`);
          await page.getByRole('button', { name: `${tag} hỏi` }).click();
        }
        return {
          theirs: main.getByText(tag),
          count: 3,
          box: main.getByLabel('Câu trả lời của bạn'),
          send: main.getByRole('button', { name: 'Gửi trả lời' }),
          lost: main.getByText('Không tìm thấy câu hỏi này.'),
        };
      }
      const p = await call(them, '/posts', { topic: 'LIFE', body: `${tag} bài` });
      await call(them, `/posts/${p.id}/comments`, { body: `${tag} bình luận` });
      const linked = place === 'bài mở từ thông báo';
      await page.goto(linked ? `/?post=${p.id}` : '/');
      const card = linked ? page.getByTestId('focused-post') : post(page, tag);
      if (!linked) await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
      return {
        theirs: linked ? card.getByText(tag) : card.getByTestId('comment'),
        count: linked ? 2 : 1,
        box: card.getByLabel('Viết bình luận'),
        send: card.getByRole('button', { name: 'Gửi bình luận' }),
        lost: card.getByText(/^(Bài viết này không còn nữa|Không tìm thấy bài viết này)\.$/),
      };
    }

    /** Khung chứa ô đang gõ. */
    const frame = (page: Page) => page.getByRole('main').locator('form:has(textarea)').locator('..').first();

    for (const place of PLACES) {
      // Câu hỏi mở từ danh sách thì rời danh sách, không có lời báo nếu chưa gõ gì.
      if (place !== 'câu hỏi mở từ danh sách')
        test(`${place}: bị chặn rồi mất mạng thì nội dung đã ẩn không hiện lại; được bỏ chặn mới hiện`, async ({
          page,
          browser,
        }) => {
          const { them, me } = await pair(page, browser);
          try {
            const { theirs, count, lost } = await openPlace(page, them, place);
            await expect(theirs).toHaveCount(count);
            await call(them, '/blocks', { userId: me.id });
            await comeBack(page);
            await expect(lost).toHaveCount(1);
            await expect(theirs).toHaveCount(0);

            await comeBackOffline(page);
            await expect(theirs).toHaveCount(0);
            await expect(lost).toHaveCount(1);

            await them.request.delete(`/api/blocks/${me.id}`);
            await page.context().setOffline(false);
            await comeBack(page);
            await expect(theirs).toHaveCount(count);
            await expect(lost).toHaveCount(0);
          } finally {
            await them.request.delete(`/api/blocks/${me.id}`);
            await them.context().close();
          }
        });

      test(`${place}: đang gõ dở thì bị chặn, nội dung ẩn mà chữ còn; bỏ chặn thì đủ lại, hết lời báo lỗi`, async ({
        page,
        browser,
      }) => {
        const { them, me } = await pair(page, browser);
        try {
          const { theirs, count, box, send, lost } = await openPlace(page, them, place);
          await expect(theirs).toHaveCount(count);
          await box.fill('chữ đang gõ');
          await call(them, '/blocks', { userId: me.id });
          await comeBack(page);
          await expect(theirs).toHaveCount(0);
          await expect(lost).toHaveCount(1);
          await expect(box).toBeVisible();
          // Phía trên không còn gì để ngăn cách thì khung không có vạch ở mép.
          if (place !== 'bình luận trên bảng tin') await expect(frame(page)).toHaveCSS('border-top-width', '0px');
          await send.click();
          await expect(lost, 'thêm lời báo của lần gửi').toHaveCount(2);
          await expect(box).toHaveValue('chữ đang gõ');

          await them.request.delete(`/api/blocks/${me.id}`);
          await comeBack(page);
          await expect(theirs).toHaveCount(count);
          await expect(box).toHaveValue('chữ đang gõ');
          await expect(lost).toHaveCount(0);

          await box.fill('');
          await call(them, '/blocks', { userId: me.id });
          await comeBack(page);
          await expect(theirs).toHaveCount(0);
          await expect(box, 'không có chữ dở thì không để lại ô trống').toHaveCount(0);
        } finally {
          await them.request.delete(`/api/blocks/${me.id}`);
          await them.context().close();
        }
      });
    }

    const LEFT = 'Câu hỏi này không còn trong danh sách. Câu trả lời đang gõ của bạn vẫn còn ở đây.';

    for (const how of ['hỏng', 'chậm'])
      for (const closed of [false, true])
        test(`câu hỏi mở từ danh sách, ${closed ? 'đã đóng lại' : 'đang mở'}: bị chặn mà tải lại câu hỏi ${how} thì nội dung vẫn ẩn, chữ đang gõ còn kèm lời báo`, async ({
          page,
          browser,
        }) => {
          const { them, me } = await pair(page, browser);
          const url = '**/api/questions/*';
          let release = () => {};
          const held = new Promise<void>((ok) => (release = ok));
          try {
            const { theirs, count, box, lost } = await openPlace(page, them, 'câu hỏi mở từ danh sách');
            await expect(theirs).toHaveCount(count);
            await box.fill('chữ đang gõ');
            const title = theirs.first().locator('xpath=ancestor-or-self::button');
            if (closed) {
              await title.click();
              await expect(box).toBeHidden();
            }
            await call(them, '/blocks', { userId: me.id });
            await page.route(url, async (r) => {
              if (how === 'hỏng')
                return r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } });
              await held;
              await r.continue();
            });
            const listed = page.waitForResponse('**/api/courses/*/questions');
            await comeBack(page);
            await listed;
            await expect(theirs).toHaveCount(0);
            await expect(page.getByText(LEFT)).toBeVisible();
            await expect(box).toHaveValue('chữ đang gõ');
            if (how === 'hỏng') {
              await page.waitForTimeout(2000);
              await expect(theirs, 'thử lại hỏng hẳn rồi vẫn ẩn').toHaveCount(0);
              await expect(page.getByText(LEFT)).toBeVisible();
            } else {
              release();
              await expect(lost).toBeVisible();
              await expect(page.getByText(LEFT)).toHaveCount(0);
              await expect(theirs).toHaveCount(0);
            }
            await expect(box).toHaveValue('chữ đang gõ');

            await page.unroute(url);
            await them.request.delete(`/api/blocks/${me.id}`);
            await comeBack(page);
            if (closed) {
              await expect(title).toHaveAttribute('aria-expanded', 'false');
              await expect(box, 'trước đó đóng thì vẫn đóng').toBeHidden();
              await title.click();
            }
            await expect(theirs).toHaveCount(count);
            await expect(box).toBeVisible();
            await expect(box).toHaveValue('chữ đang gõ');
          } finally {
            release();
            await them.request.delete(`/api/blocks/${me.id}`);
            await them.context().close();
          }
        });

    test('câu hỏi đang gõ dở bị câu mới đẩy khỏi phần đã tải: chữ còn kèm lời báo, vẫn gửi được', async ({
      page,
      browser,
    }) => {
      const { them } = await pair(page, browser);
      try {
        const { theirs, count, box, send } = await openPlace(page, them, 'câu hỏi mở từ danh sách');
        await expect(theirs).toHaveCount(count);
        await box.fill('chữ đang gõ');
        const url = '**/api/courses/*/questions';
        await page.route(url, async (r) => {
          const res = await r.fetch();
          const body = (await res.json()) as { items: unknown[] };
          await r.fulfill({ response: res, json: { ...body, items: body.items.slice(1) } });
        });
        await comeBack(page);
        await expect(page.getByText(LEFT)).toBeVisible();
        await expect(theirs).toHaveCount(0);
        await expect(box).toHaveValue('chữ đang gõ');
        await page.unroute(url);
        await send.click();
        await expect(theirs).toHaveCount(count);
        await expect(page.getByRole('main').getByText('chữ đang gõ')).toBeVisible();
      } finally {
        await them.context().close();
      }
    });

    test('tìm người và hỏi đáp đã mở từ trước: chặn rồi quay lại thì không còn người đó, không tải lại trang', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const { items } = (await (await page.request.get('/api/sections')).json()) as {
        items: { course: { id: string } }[];
      };
      const title = `Câu hỏi của họ ${Date.now()}`;
      await call(them, `/courses/${items[0].course.id}/questions`, { title, body: 'Ai biết không?' });
      const question = page.getByTestId('question-item').filter({ hasText: title });
      const person = page.getByTestId('person').filter({ has: page.locator(`a[href="/u/${other.id}"]`) });
      try {
        await page.goto(`/courses/${items[0].course.id}?tab=qa`);
        let loads = 0;
        page.on('domcontentloaded', () => void loads++);
        await expect(question).toBeVisible();
        // Đi tiếp trong ứng dụng để danh sách hỏi đáp còn trong bộ nhớ.
        await page.evaluate((q) => {
          const next = (window as unknown as { next: { router: { push: (url: string) => void } } }).next;
          next.router.push(`/people?q=${encodeURIComponent(q)}`);
        }, other.name);
        await person.getByRole('link').click();
        await ask(page, page.getByRole('main'), 'người dùng', other);
        await agree(page, other);
        await expect(page.getByText('Bạn đã chặn người này.')).toBeVisible();
        await page.goBack();
        await expect(page.getByRole('heading', { name: 'Tìm người' })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(person).toHaveCount(0);
        await page.goBack();
        await expect(page.getByRole('heading', { name: 'Hỏi đáp' })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(question).toHaveCount(0);
        expect(loads).toBe(0);
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('người đang chặn mình: trang cá nhân báo không tìm thấy ngay, không tự hỏi lại', async ({ page, browser }) => {
      const { them, me, other } = await pair(page, browser);
      await call(them, '/blocks', { userId: me.id });
      let asked = 0;
      page.on('response', (r) => void (r.url().endsWith(`/api/users/${other.id}`) && asked++));
      try {
        await page.goto(`/u/${other.id}`);
        await expect(page.getByText('Không tìm thấy người dùng này.')).toBeVisible();
        expect(asked).toBe(1);
      } finally {
        await them.request.delete(`/api/blocks/${me.id}`);
        await them.context().close();
      }
    });

    test('chỉ dùng bàn phím: chặn ở bảng tin rồi bỏ chặn; thông báo tải lại ngay, tiêu điểm ở lại trong danh sách', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const tag = `ban-phim-${Date.now()}`;
      const own = await call(page, '/posts', { topic: 'LIFE', body: `${tag} của mình` });
      await call(them, '/posts', { topic: 'LIFE', body: `${tag} của họ` });
      try {
        await page.goto('/');
        await post(page, `${tag} của họ`).getByRole('button', { name: 'Tùy chọn cho bài viết' }).focus();
        await page.keyboard.press('Enter');
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        await expect(dialog(page, other).getByRole('button', { name: 'Hủy' })).toBeFocused();
        await page.keyboard.press('Tab');
        const reloaded = page.waitForRequest(/\/api\/notifications\?/);
        await page.keyboard.press('Enter');
        await reloaded;
        await expect(post(page, `${tag} của họ`)).toHaveCount(0);
        await expect(post(page, `${tag} của mình`), 'bài kế bên').toBeFocused();

        // Thông báo đã nhận thì giữ, chỉ không có thêm từ người đó (bài của mình nay họ cũng không mở được).
        const res = await them.request.post(`/api/posts/${own.id}/comments`, { data: { body: 'còn đó không' } });
        expect(res.status()).toBe(404);

        await page.goto('/settings/blocked');
        await page.getByRole('button', { name: `Bỏ chặn ${other.name}` }).focus();
        await page.keyboard.press('Enter');
        await expect(dialog(page, other, true).getByRole('button', { name: 'Hủy' })).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expect(page.getByText('Bạn chưa chặn ai.')).toBeVisible();
        await expect(page.getByRole('region', { name: 'Danh sách người đã chặn' })).toBeFocused();
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('mất mạng: chặn và bỏ chặn báo ngay trong hộp, không đổi gì', async ({ page, browser, context }) => {
      const { them, other } = await pair(page, browser);
      await page.goto(`/u/${other.id}`);
      await ask(page, page.getByRole('main'), 'người dùng', other);
      await context.setOffline(true);
      await agree(page, other);
      await expect(dialog(page, other).getByRole('alert')).toContainText('Không kết nối được máy chủ');
      await context.setOffline(false);
      await call(page, '/blocks', { userId: other.id });
      try {
        await page.goto('/settings/blocked');
        await page.getByRole('button', { name: `Bỏ chặn ${other.name}` }).click();
        await context.setOffline(true);
        const box = dialog(page, other, true);
        await box.getByRole('button', { name: 'Bỏ chặn' }).click();
        await expect(box.getByRole('alert')).toContainText('Không kết nối được máy chủ');
        await expect(page.getByTestId('blocked-user')).toHaveCount(1);
        await context.setOffline(false);
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('bài của trang mà người đăng chặn nhau với mình: không nhắc người đăng, không có mục Chặn', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const admin = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
      await loginDemo(admin, 'admin@demo.test');
      const name = `Đoàn trường ${Date.now()}`;
      const { id } = await call(admin, '/pages', { name, kind: 'CLUB' });
      await call(admin, `/pages/${id}/admins`, { userId: other.id });
      const body = `bài của trang ${Date.now()}`;
      await call(them, `/pages/${id}/posts`, { topic: 'EVENT', body });
      try {
        await page.goto('/');
        await expect(post(page, body)).toContainText(`đăng bởi ${other.name}`);
        await ask(page, post(page, body), 'bài viết', other);
        await agree(page, other);
        await expect(post(page, body)).not.toContainText('đăng bởi');
        await expect(post(page, body)).toContainText(name);
        await post(page, body).getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
        await expect(page.getByRole('menuitem', { name: 'Báo cáo' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: /^Chặn/ })).toHaveCount(0);
        await page.keyboard.press('Escape');
        await post(page, body).getByTestId('post-page').click();
        await expect(page).toHaveURL(new RegExp(`/pages/${id}$`));
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await Promise.all([them.context().close(), admin.context().close()]);
      }
    });

    test('câu trả lời được chọn không xem được: có câu báo tại chỗ, vẫn ghi đã có đáp án, số trả lời khớp', async ({
      page,
      browser,
    }) => {
      const { them, other } = await pair(page, browser);
      const { items } = (await (await page.request.get('/api/sections')).json()) as {
        items: { course: { id: string } }[];
      };
      const courseId = items[0].course.id;
      const title = `Đáp án khuất ${Date.now()}`;
      const q = await call(page, `/courses/${courseId}/questions`, { title, body: 'Ai biết không?' });
      const a = await call(them, `/questions/${q.id}/answers`, { body: 'Xem chương 2' });
      await call(page, `/answers/${a.id}/accept`);
      await call(page, '/blocks', { userId: other.id });
      try {
        await page.goto(`/courses/${courseId}?tab=qa&q=${q.id}`);
        const item = page.getByTestId('question-item').filter({ hasText: title });
        await expect(item).toContainText('0 trả lời · Đã có đáp án');
        await expect(item.getByText('Câu trả lời được chọn hiện không xem được.')).toBeVisible();
        await expect(item.getByText('Chưa có câu trả lời.')).toHaveCount(0);
        await expect(item.getByTestId('answer-item')).toHaveCount(0);
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.context().close();
      }
    });

    test('tin bán: người bán chặn mình lúc đang mở thì nút nhắn mất đi; đã mua rồi thì vẫn xem được, không có nút nhắn', async ({
      page,
      browser,
    }) => {
      const { them, me, other } = await pair(page, browser);
      const title = `Tin bán ${Date.now()}`;
      const { id } = await call(them, '/market/listings', { title, price: 1000, category: 'Khác' });
      const contact = page.getByRole('button', { name: 'Nhắn người bán' });
      try {
        await page.goto(`/market/${id}`);
        await expect(contact).toBeVisible();
        await call(them, '/blocks', { userId: me.id });
        await contact.click();
        await expect(page.getByRole('main').getByText('Không tìm thấy tin bán hàng này.')).toBeVisible();
        await expect(contact).toHaveCount(0);
        await expect(page.getByRole('main').getByRole('link', { name: 'Về Chợ' })).toBeVisible();
        await them.request.delete(`/api/blocks/${me.id}`);

        // Người bán chỉ ghi được người mua đã nhắn riêng cho mình.
        const conv = await call(page, `/market/listings/${id}/contact`);
        await call(page, `/conversations/${conv.id}/messages`, { body: 'Mình mua', clientId: crypto.randomUUID() });
        await call(them, `/market/listings/${id}/sold`, { buyerId: me.id });
        await call(page, '/blocks', { userId: other.id });
        await page.goto(`/market/${id}`);
        await expect(page.getByTestId('sold-badge')).toBeVisible();
        await expect(contact).toHaveCount(0);
        await expect(page.getByRole('group', { name: 'Đánh giá người bán' })).toBeVisible();
      } finally {
        await page.request.delete(`/api/blocks/${other.id}`);
        await them.request.delete(`/api/blocks/${me.id}`);
        await them.context().close();
      }
    });
  });

test('danh sách chặn: người có ảnh thì hiện ảnh, tên dài không làm tràn trang', async ({ page }) => {
  await loginDemo(page, ME);
  const items = [
    { userId: 'a', name: 'Nguyễn Thị Hoàng Phương Thảo Nguyên Anh', avatarUrl: '/icon.svg', createdAt: T },
    { userId: 'b', name: 'Bình', avatarUrl: null, createdAt: T },
  ];
  await page.route('**/api/blocks', (r) => r.fulfill({ json: { items } }));
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/settings/blocked');
  const rows = page.getByTestId('blocked-user');
  await expect(rows.first().locator('img')).toHaveAttribute('src', '/icon.svg');
  await expect(rows.last()).toContainText('B');
  await expect(rows.first()).toContainText('Chặn ngày 01/12/2026');
  for (const b of await rows.getByRole('button').all())
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});
