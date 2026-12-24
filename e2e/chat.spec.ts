import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

interface Conv {
  id: string;
  type: string;
  title: string;
}

/** Hội thoại lớp mà sinh viên và giảng viên cùng tham gia. */
async function sharedSectionConversation(student: Page, lecturer: Page): Promise<Conv> {
  const list = async (p: Page) => ((await (await p.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] }).items;
  const [a, b] = [await list(student), await list(lecturer)];
  const ids = new Set(b.map((c) => c.id));
  const shared = a.find((c) => c.type === 'SECTION' && ids.has(c.id));
  if (!shared) throw new Error('Không có hội thoại lớp chung giữa sv1 và gv1 (chưa seed?).');
  return shared;
}

async function twoUsers(browser: Browser) {
  const sCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const lCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const student = await sCtx.newPage();
  const lecturer = await lCtx.newPage();
  await loginDemo(student, 'sv1@demo.test');
  await loginDemo(lecturer, 'gv1@demo.test');
  const conv = await sharedSectionConversation(student, lecturer);
  await student.goto(`/chat/${conv.id}`);
  await lecturer.goto(`/chat/${conv.id}`);
  await expect(student.getByLabel('Nhập tin nhắn')).toBeVisible();
  await expect(lecturer.getByLabel('Nhập tin nhắn')).toBeVisible();
  // Chờ socket nối xong ở cả hai bên trước khi đo.
  await student.waitForTimeout(1500);
  return { sCtx, lCtx, student, lecturer, conv };
}

test('hai trình duyệt nhận tin của nhau không cần tải lại (đo độ trễ)', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer } = await twoUsers(browser);
  const latencies: number[] = [];
  for (let i = 0; i < 3; i++) {
    const text = `Xin chào ${Date.now()}-${i}`;
    // Máy nhận ghi mốc thời gian ngay khi chữ xuất hiện trong DOM; máy gửi ghi mốc lúc bấm gửi.
    await student.evaluate(() => {
      (window as unknown as { __t0: number }).__t0 = 0;
      document.addEventListener('click', () => ((window as unknown as { __t0: number }).__t0 = performance.timeOrigin + performance.now()), true);
    });
    const seen = lecturer.evaluate(
      (t) =>
        new Promise<number>((resolve) => {
          const check = () => {
            if (document.body.innerText.includes(t)) {
              resolve(performance.timeOrigin + performance.now());
              return true;
            }
            return false;
          };
          new MutationObserver((_, obs) => check() && obs.disconnect()).observe(document.body, { childList: true, subtree: true, characterData: true });
        }),
      text,
    );
    await student.getByLabel('Nhập tin nhắn').fill(text);
    await student.getByRole('button', { name: 'Gửi', exact: true }).click();
    const t1 = await seen;
    const t0 = await student.evaluate(() => (window as unknown as { __t0: number }).__t0);
    latencies.push(Math.round(t1 - t0));
    await expect(lecturer.getByTestId('message').filter({ hasText: text })).toHaveCount(1);
    await expect(student.getByTestId('message').filter({ hasText: text })).toHaveCount(1);
  }
  console.log(`ĐỘ TRỄ gửi→hiện bên nhận (ms): ${latencies.join(', ')}`);
  test.info().annotations.push({ type: 'latency-ms', description: latencies.join(',') });
  expect(Math.max(...latencies)).toBeLessThan(1000);
  await sCtx.close();
  await lCtx.close();
});

test('mất mạng khi gửi → tin hiện "đang gửi", có mạng lại → gửi đúng một lần', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer, conv } = await twoUsers(browser);
  const text = `Tin lúc mất mạng ${Date.now()}`;
  await sCtx.setOffline(true);
  await student.getByLabel('Nhập tin nhắn').fill(text);
  await student.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(student.getByTestId('pending-message').filter({ hasText: text })).toContainText('đang gửi');
  await student.waitForTimeout(1500);
  await expect(lecturer.getByText(text)).toHaveCount(0);

  await sCtx.setOffline(false);
  await expect(lecturer.getByTestId('message').filter({ hasText: text })).toHaveCount(1, { timeout: 15_000 });
  await expect(student.getByTestId('message').filter({ hasText: text })).toHaveCount(1, { timeout: 15_000 });
  await expect(student.getByTestId('pending-message')).toHaveCount(0);
  await student.waitForTimeout(1500);
  const { items } = (await (await student.request.get(`/api/conversations/${conv.id}/messages?limit=20`)).json()) as { items: { body: string }[] };
  expect(items.filter((m) => m.body === text)).toHaveLength(1);
  await sCtx.close();
  await lCtx.close();
});

test('/people: tìm người rồi "Nhắn tin" mở hội thoại riêng', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/people');
  await page.getByLabel(/Tìm theo tên/).fill('Nguyen');
  const row = page.getByTestId('person').first();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Nhắn tin' }).click();
  await expect(page.getByTestId('thread-title')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]+$/);
});

test('/chat liệt kê hội thoại và bấm vào mở khung tin', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/chat');
  await expect(page.getByTestId('conversation-item').first()).toBeVisible();
  await page.getByTestId('conversation-item').first().click();
  await expect(page.getByLabel('Nhập tin nhắn')).toBeVisible();
});

async function bodies(page: Page, convId: string): Promise<string[]> {
  const { items } = (await (await page.request.get(`/api/conversations/${convId}/messages?limit=100`)).json()) as { items: { body: string }[] };
  return items.map((m) => m.body);
}

test('/people → Nhắn tin → hai trình duyệt nhắn nhau theo thời gian thực (phòng được vào sau khi đã nối)', async ({ browser }) => {
  const sCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const lCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const student = await sCtx.newPage();
  const lecturer = await lCtx.newPage();
  await loginDemo(student, 'sv1@demo.test');
  await loginDemo(lecturer, 'gv1@demo.test');
  const lecturerName = ((await (await lecturer.request.get('/api/me')).json()) as { name: string }).name;

  // Giảng viên đang mở danh sách (socket đã nối) trước khi sinh viên tạo hội thoại.
  await lecturer.goto('/chat');
  await expect(lecturer.getByRole('heading', { name: 'Đoạn chat' })).toBeVisible();
  await lecturer.waitForTimeout(1500);

  await student.goto('/people');
  await student.getByLabel(/Tìm theo tên/).fill(lecturerName);
  await student.getByTestId('person').filter({ hasText: lecturerName }).first().getByRole('button', { name: 'Nhắn tin' }).click();
  await expect(student.getByTestId('thread-title')).toBeVisible({ timeout: 30_000 });
  await student.waitForTimeout(1000);

  const first = `Chào thầy ${Date.now()}`;
  await student.getByLabel('Nhập tin nhắn').fill(first);
  await student.getByRole('button', { name: 'Gửi', exact: true }).click();
  // Danh sách của giảng viên tự có hội thoại với tin vừa gửi, không cần tải lại.
  const item = lecturer.getByTestId('conversation-item').filter({ hasText: first });
  await expect(item).toBeVisible({ timeout: 10_000 });
  await item.click();
  await expect(lecturer.getByTestId('message').filter({ hasText: first })).toHaveCount(1);

  const second = `Em hỏi thêm ${Date.now()}`;
  await student.getByLabel('Nhập tin nhắn').fill(second);
  await student.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(lecturer.getByTestId('message').filter({ hasText: second })).toHaveCount(1, { timeout: 5000 });

  const reply = `Thầy trả lời ${Date.now()}`;
  await lecturer.getByLabel('Nhập tin nhắn').fill(reply);
  await lecturer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(student.getByTestId('message').filter({ hasText: reply })).toHaveCount(1, { timeout: 5000 });
  await sCtx.close();
  await lCtx.close();
});

test('đăng xuất rồi đăng nhập lại ngay trong cùng tab → tin mới vẫn tới theo thời gian thực', async ({ browser }) => {
  const sCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const lCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const student = await sCtx.newPage();
  const lecturer = await lCtx.newPage();
  await loginDemo(student, 'sv1@demo.test');
  await loginDemo(lecturer, 'gv1@demo.test');
  const conv = await sharedSectionConversation(student, lecturer);
  await lecturer.goto(`/chat/${conv.id}`);
  await expect(lecturer.getByLabel('Nhập tin nhắn')).toBeVisible();

  await student.goto('/chat');
  await student.waitForTimeout(1500);
  // Điều hướng trong trang (không tải lại) để giữ nguyên bộ nhớ JS giữa hai lần đăng nhập.
  await student.getByRole('link', { name: 'Menu', exact: true }).click();
  await student.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(student).toHaveURL(/\/login$/);
  await student.getByLabel('Email').fill('sv1@demo.test');
  await student.getByLabel('Mã truy cập').fill(process.env.DEMO_PASSCODE ?? 'demo-passcode');
  await student.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(student).toHaveURL(/\/$/);
  await student.getByRole('link', { name: 'Tin nhắn' }).click();
  await student.getByTestId('conversation-item').filter({ hasText: conv.title }).first().click();
  await expect(student.getByLabel('Nhập tin nhắn')).toBeVisible();
  await student.waitForTimeout(1500);

  const text = `Sau đăng nhập lại ${Date.now()}`;
  await lecturer.getByLabel('Nhập tin nhắn').fill(text);
  await lecturer.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(student.getByTestId('message').filter({ hasText: text })).toHaveCount(1, { timeout: 5000 });
  await sCtx.close();
  await lCtx.close();
});

test('hàng đợi gửi lại theo người dùng: tin của người khác không bị gửi, đăng xuất xóa hàng đợi', async ({ browser }) => {
  const sCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const lCtx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const student = await sCtx.newPage();
  const lecturer = await lCtx.newPage();
  await loginDemo(student, 'sv1@demo.test');
  await loginDemo(lecturer, 'gv1@demo.test');
  const conv = await sharedSectionConversation(student, lecturer);
  const me = (await (await student.request.get('/api/me')).json()) as { id: string };
  await student.goto(`/chat/${conv.id}`);
  await expect(student.getByLabel('Nhập tin nhắn')).toBeVisible();
  await student.waitForTimeout(1000);

  const foreign = `Của người khác ${Date.now()}`;
  const own = `Của tôi ${Date.now()}`;
  const put = (entry: object) =>
    student.evaluate(
      (e) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('utt-connect');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('outbox', 'readwrite');
            tx.objectStore('outbox').put(e, (e as { clientId: string }).clientId);
            tx.oncomplete = () => resolve();
          };
        }),
      entry,
    );
  const base = { conversationId: conv.id, replyToId: null, attachmentIds: [], createdAt: Date.now(), status: 'pending', attempts: 0, nextAttemptAt: 0 };
  await put({ ...base, clientId: crypto.randomUUID(), userId: 'nguoi-khac', body: foreign });
  await put({ ...base, clientId: crypto.randomUUID(), userId: me.id, body: own });
  await student.reload();
  await expect(student.getByTestId('message').filter({ hasText: own })).toHaveCount(1, { timeout: 15_000 });
  await student.waitForTimeout(2000);
  expect(await bodies(student, conv.id)).not.toContain(foreign);
  await expect(student.getByText(foreign)).toHaveCount(0);

  // Trong khung tin thanh dưới bị ẩn: quay về danh sách rồi mới mở Menu.
  await student.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await student.getByRole('link', { name: 'Menu', exact: true }).click();
  await student.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(student).toHaveURL(/\/login$/);
  const left = await student.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('utt-connect');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('outbox', 'readonly').objectStore('outbox').count();
          req.onsuccess = () => resolve(req.result);
        };
      }),
  );
  expect(left).toBe(0);
  await sCtx.close();
  await lCtx.close();
});

test('khung tin 375px: tiêu đề hội thoại thay thanh trên, ẩn thanh dưới, ô nhập nằm sát đáy màn hình', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] };
  const section = items.find((c) => c.type === 'SECTION')!;
  await page.goto(`/chat/${section.id}`);
  await expect(page.getByLabel('Nhập tin nhắn')).toBeVisible();
  await expect(page.getByTestId('topbar')).toHaveCount(0);
  const composer = await page.getByLabel('Nhập tin nhắn').boundingBox();
  await expect(page.getByTestId('bottom-nav')).toHaveCount(0);
  const viewport = page.viewportSize()!;
  expect(Math.abs(viewport.height - (composer!.y + composer!.height + 8))).toBeLessThan(16);
  await page.getByRole('button', { name: 'Thông tin hội thoại' }).click();
  await expect(page.getByTestId('thread-info').getByRole('link', { name: /Xem thành viên/ })).toBeVisible();
  console.log('Lỗi console:', JSON.stringify(errors));
  expect(errors).toEqual([]);
});

const post = async (page: Page, conversationId: string, body: string, extra: object = {}) => {
  const res = await page.request.post(`/api/conversations/${conversationId}/messages`, { data: { clientId: crypto.randomUUID(), body, ...extra } });
  expect(res.ok()).toBeTruthy();
};
const send = async (page: Page, body: string) => {
  await page.getByLabel('Nhập tin nhắn').fill(body);
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
};
const message = (page: Page, text: string) => page.getByTestId('message').filter({ hasText: text });
const menuOf = (page: Page, text: string) => message(page, text).getByRole('button', { name: /^Tùy chọn cho tin nhắn/ });
const scrollerOf = (page: Page) => page.getByTestId('message-list');
/** Khoảng còn cuộn được phía dưới: 0 là đang ở cuối. */
const toEnd = (page: Page) => scrollerOf(page).evaluate((el) => Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));

/** Nhóm chat lớp có đủ tin cho hơn một trang, người gửi là giảng viên. */
async function longThread(page: Page, browser: Browser) {
  await loginDemo(page, 'sv1@demo.test');
  const ctx = await browser.newContext();
  const lecturer = await ctx.newPage();
  await loginDemo(lecturer, 'gv1@demo.test');
  const conv = await sharedSectionConversation(page, lecturer);
  const tag = `dai-${Date.now()}`;
  for (let i = 0; i < 45; i++) await post(lecturer, conv.id, `${tag}-${i}.`);
  await page.goto(`/chat/${conv.id}`);
  await expect(message(page, `${tag}-44.`)).toBeInViewport();
  await page.waitForTimeout(1000);
  return { ctx, lecturer, conv, tag };
}

test('gửi liền hai tin: mỗi tin hiện một lần, đúng thứ tự, gõ tiếp được ngay; gửi xong không chạy lại hiệu ứng', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const run = Element.prototype.animate;
    Object.assign(window, { runs: 0 });
    Element.prototype.animate = function (...args) {
      (window as unknown as { runs: number }).runs++;
      return run.apply(this, args);
    };
  });
  const { ctx, conv } = await longThread(page, browser);
  const runs = () => page.evaluate(() => (window as unknown as { runs: number }).runs);
  expect(await runs(), 'mở hội thoại thì không chạy gì').toBe(0);
  const text = `lien-${Date.now()}`;
  await send(page, `${text} một`);
  await expect(page.getByLabel('Nhập tin nhắn')).toHaveValue('');
  await expect(page.getByLabel('Nhập tin nhắn')).toBeFocused();
  await send(page, `${text} hai`);
  await expect(message(page, text)).toHaveCount(2);
  await expect(page.getByTestId('pending-message')).toHaveCount(0);
  expect((await message(page, text).allInnerTexts()).map((t) => /một|hai/.exec(t)![0])).toEqual(['một', 'hai']);
  await expect.poll(() => toEnd(page)).toBe(0);
  // Mỗi tin: danh sách đẩy lên và tin bay vào.
  expect(await runs()).toBe(4);

  // Gửi rồi sang ngay hội thoại khác: ở đó không có tin nào bay, tin vừa gửi nằm đúng chỗ cũ.
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] };
  await send(page, `${text} ba`);
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  const before = await runs();
  await page.locator(`a[href="/chat/${items.find((c) => c.id !== conv.id)!.id}"]`).click();
  await expect(page.getByLabel('Nhập tin nhắn').or(page.getByTestId('readonly-note'))).toBeVisible();
  await page.waitForTimeout(800);
  await expect(message(page, `${text} ba`).or(page.getByTestId('pending-message'))).toHaveCount(0);
  expect(await runs()).toBe(before);
  await page.goBack();
  await page.locator(`a[href="/chat/${conv.id}"]`).click();
  await expect(message(page, text).last()).toContainText('ba');
  await ctx.close();
});

test('đang đọc tin cũ mà có tin mới: chỗ đang đọc đứng yên; tải tin cũ hơn cũng vậy, kể cả sau một lần tải hỏng', async ({ page, browser }) => {
  const { ctx, lecturer, conv, tag } = await longThread(page, browser);
  const scroller = scrollerOf(page);
  const top = () => scroller.evaluate((el) => el.scrollTop);
  await scroller.evaluate((el) => (el.scrollTop = 400));
  await page.waitForTimeout(200);
  let before = await top();
  await post(lecturer, conv.id, `${tag}-moi.`);
  await expect(message(page, `${tag}-moi.`)).toHaveCount(1);
  expect(Math.abs((await top()) - before)).toBeLessThan(2);

  const first = message(page, `${tag}-`).first();
  await page.route('**/messages?*cursor=*', (r) => r.abort());
  await scroller.evaluate((el) => (el.scrollTop = 30));
  await page.waitForTimeout(500);
  before = await top();
  await post(lecturer, conv.id, `${tag}-moinua.`);
  await expect(message(page, `${tag}-moinua.`)).toHaveCount(1);
  expect(Math.abs((await top()) - before)).toBeLessThan(2);

  // Tin mới tới đúng lúc đang chờ tin cũ.
  await page.unroute('**/messages?*cursor=*');
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/messages?*cursor=*', async (r) => {
    await held;
    await r.continue();
  });
  const label = (await first.innerText()).match(/dai-\d+-\d+\./)![0];
  // Đo bong bóng: dòng tên phía trên nó mất đi khi tin cũ của cùng người hiện ra.
  const y = async () => (await message(page, label).locator('[data-bubble]').boundingBox())!.y;
  const count = await page.getByTestId('message').count();
  await scroller.evaluate((el) => (el.scrollTop = 20));
  await page.waitForTimeout(300);
  const at = await y();
  await post(lecturer, conv.id, `${tag}-giua.`);
  await expect(message(page, `${tag}-giua.`)).toHaveCount(1);
  expect(Math.abs((await y()) - at)).toBeLessThan(2);
  release();
  await expect.poll(() => page.getByTestId('message').count()).toBeGreaterThan(count + 1);
  expect(Math.abs((await y()) - at)).toBeLessThan(4);
  await ctx.close();
});

test('gửi ảnh, tin rất dài khi đang ở cuối: ảnh tải xong vẫn thấy trọn; đang đọc phía trên mà gửi thì về cuối', async ({ page, browser }) => {
  const { ctx } = await longThread(page, browser);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/attachments/*/content', async (r) => {
    await held;
    await r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220"/>' });
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const text = `kem anh ${Date.now()} ${'rất dài '.repeat(120)}`;
  await scrollerOf(page).evaluate((el) => (el.scrollTop = 300));
  await page.getByTestId('file-input').setInputFiles({ name: 'anh.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Bỏ anh.png' })).toBeVisible();
  await send(page, text);
  const img = message(page, text.slice(0, 20)).getByRole('img', { name: 'anh.png' });
  await expect(img).toHaveCount(1);
  await expect.poll(() => toEnd(page)).toBe(0);
  release();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect.poll(() => toEnd(page)).toBe(0);
  await expect(img).toBeInViewport({ ratio: 1 });
  await ctx.close();
});

test('máy đặt giảm chuyển động: gửi tin xong không có hiệu ứng nào chạy', async ({ page, browser }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { ctx } = await longThread(page, browser);
  const text = `dung-yen-${Date.now()}`;
  await send(page, text);
  await expect(page.getByText(text)).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await ctx.close();
});

test('nhắn cho người vừa chặn mình: báo lý do, có "Thử lại" và "Xóa"', async ({ page, browser }) => {
  await loginDemo(page, 'sv1@demo.test');
  const ctx = await browser.newContext();
  const peer = await ctx.newPage();
  await loginDemo(peer, 'sv3@demo.test');
  const id = async (p: Page) => ((await (await p.request.get('/api/me')).json()) as { id: string }).id;
  const [mine, theirs] = [await id(page), await id(peer)];
  const conv = (await (await page.request.post('/api/conversations/direct', { data: { userId: theirs } })).json()) as Conv;
  await page.goto(`/chat/${conv.id}`);
  await expect(page.getByLabel('Nhập tin nhắn')).toBeVisible();
  await page.waitForTimeout(1000);
  expect((await peer.request.post('/api/blocks', { data: { userId: mine } })).ok()).toBeTruthy();
  try {
    await send(page, 'Còn đó không?');
    const failed = page.getByTestId('pending-message');
    await expect(failed).toContainText('Bạn không thể nhắn tin cho người này.');
    await expect(failed).not.toContainText('đang gửi');
    await expect(failed.getByRole('button', { name: 'Thử lại' })).toBeVisible();
    await failed.getByRole('button', { name: 'Xóa' }).click();
    await expect(failed).toHaveCount(0);
  } finally {
    await peer.request.delete(`/api/blocks/${mine}`);
    await ctx.close();
  }
});

test('kênh thông báo: sinh viên thấy câu chỉ đọc, giảng viên đăng thì tin hiện ngay', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer } = await twoUsers(browser);
  const list = async (p: Page) => ((await (await p.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] }).items;
  const own = new Set((await list(lecturer)).map((c) => c.id));
  const channel = (await list(student)).find((c) => c.type === 'ANNOUNCEMENT' && own.has(c.id))!;
  await student.goto(`/chat/${channel.id}`);
  await expect(student.getByTestId('readonly-note')).toHaveText('Chỉ giảng viên của lớp đăng được ở kênh này.');
  await student.waitForTimeout(1000);
  const text = `thong-bao-${Date.now()}`;
  await post(lecturer, channel.id, text);
  await expect(message(student, text)).toBeInViewport({ ratio: 1 });
  await expect(student.getByTestId('readonly-note')).toBeVisible();
  await sCtx.close();
  await lCtx.close();
});

test('giảng viên mở menu tin cuối của mình và của sinh viên: đủ mục, có Ghim, không bị khung cắt, cả ở cửa sổ nổi', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer, conv } = await twoUsers(browser);
  const text = `menu-${Date.now()}`;
  await post(lecturer, conv.id, `${text} của tôi`);
  await post(student, conv.id, `${text} của em`);
  const check = async (page: Page) => {
    for (const [who, items] of [
      ['của tôi', ['Trả lời', 'Chuyển tiếp', 'Ghim', 'Sửa', 'Thu hồi']],
      ['của em', ['Trả lời', 'Chuyển tiếp', 'Ghim', 'Báo cáo', /^Chặn /]],
    ] as const) {
      await menuOf(page, `${text} ${who}`).click();
      const menu = page.getByRole('menu');
      await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      for (const name of items) {
        const item = menu.getByRole('menuitem', { name, exact: true });
        await expect(item).toBeInViewport({ ratio: 1 });
        await item.click({ trial: true, timeout: 1000 });
      }
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  };
  await check(lecturer);
  await menuOf(lecturer, `${text} của em`).click();
  await lecturer.getByRole('menuitem', { name: 'Trả lời' }).click();
  await expect(lecturer.getByLabel('Nhập tin nhắn')).toBeFocused();
  await lecturer.setViewportSize({ width: 1280, height: 800 });
  await lecturer.goto('/');
  await lecturer.getByRole('button', { name: /^Đoạn chat/ }).click();
  await lecturer.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
  await expect(lecturer.getByTestId('chat-dock').getByText(`${text} của em`)).toBeVisible();
  await check(lecturer);
  await sCtx.close();
  await lCtx.close();
});

test('bảng "Ai đã xem" nằm trọn màn hình, kể cả khi tin ở sát đỉnh khung', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer } = await twoUsers(browser);
  await student.setViewportSize({ width: 375, height: 420 });
  const text = `xem-${Date.now()}`;
  await send(student, text);
  await expect(message(lecturer, text)).toBeVisible();
  await student.waitForTimeout(800);
  await student.reload();
  const seen = student.getByRole('button', { name: /đã xem/ });
  await expect(seen).toBeVisible();
  await scrollerOf(student).evaluate((el) => (el.scrollTop -= el.clientHeight - 150));
  await seen.click();
  const panel = student.getByRole('dialog', { name: /Ai đã xem/ });
  await expect(panel.getByText(/^Đã xem \(/)).toBeVisible();
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await expect(panel).toBeInViewport({ ratio: 1 });
  await panel.getByText(/^Đã xem \(/).click({ trial: true, timeout: 1000 });
  await student.keyboard.press('Escape');
  await expect(seen).toBeFocused();
  await sCtx.close();
  await lCtx.close();
});

for (const [width, dock] of [[375, false], [320, false], [1280, true]] as const) {
  test(`sửa tin ở ${width}px${dock ? ' trong cửa sổ nổi' : ''}: không tràn, thấy nút Lưu, con trỏ cuối câu; Esc thì tiêu điểm về nút menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await loginDemo(page, 'sv1@demo.test');
    const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] };
    const conv = items.find((c) => c.type === 'SECTION')!;
    const text = `sua-${Date.now()}`;
    await post(page, conv.id, text);
    if (dock) {
      await page.goto('/');
      await page.getByRole('button', { name: /^Đoạn chat/ }).click();
      await page.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
    } else await page.goto(`/chat/${conv.id}`);
    const row = message(page, text);
    await menuOf(page, text).click();
    await page.getByRole('menuitem', { name: 'Sửa' }).click();
    const box = page.getByLabel('Sửa tin nhắn');
    await expect(box).toBeFocused();
    expect(await box.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(text.length);
    for (const name of ['Hủy', 'Lưu']) await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    expect(await box.evaluate((el) => {
      const list = el.closest('[class*=overflow-y-auto]')!;
      return list.scrollWidth - list.clientWidth;
    })).toBe(0);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect(row.getByRole('button', { name: /^Tùy chọn cho tin nhắn/ })).toBeFocused();
  });
}

test('đổi hội thoại khi đang gõ và đang tải tệp: quay lại thì chữ còn nguyên và tệp tải tiếp', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] };
  const [a, b] = items.filter((c) => c.type !== 'ANNOUNCEMENT');
  const open = (c: Conv) => page.locator(`a[href="/chat/${c.id}"]`).click();
  const input = page.getByLabel('Nhập tin nhắn');
  await page.goto('/chat');
  await open(a);
  await input.fill('Đang gõ dở');
  await page.route('**/api/uploads', () => undefined);
  await page.getByTestId('file-input').setInputFiles({ name: 'de-cuong.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') });
  await expect(page.getByRole('button', { name: 'Ngừng tải' })).toBeVisible();
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await open(b);
  await expect(input).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Ngừng tải' })).toHaveCount(0);
  await page.unrouteAll();
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await open(a);
  await expect(input).toHaveValue('Đang gõ dở');
  await expect(page.getByRole('button', { name: 'Bỏ de-cuong.txt' })).toBeVisible();
  await page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(page.getByTestId('message').last()).toContainText('de-cuong.txt');
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await open(a);
  await expect(input).toHaveValue('');
});

test('chữ phóng to 200% ở 375px: danh sách không tràn, bong bóng và ô nhập còn đủ chỗ', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] };
  const conv = items.find((c) => c.type === 'SECTION')!;
  await post(page, conv.id, 'Chữ to thì tin vẫn phải đọc được, mỗi dòng phải có vài chữ.');
  const big = () => page.addStyleTag({ content: 'html { font-size: 200%; }' });
  await page.goto('/chat');
  await big();
  await expect(page.getByTestId('conversation-item').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.goto(`/chat/${conv.id}`);
  await big();
  await expect(page.getByTestId('message').last()).toBeVisible();
  const width = async (l: Locator) => Math.round((await l.boundingBox())!.width);
  expect(await width(page.getByTestId('message').last().getByText('Chữ to thì tin'))).toBeGreaterThan(200);
  expect(await width(page.getByLabel('Nhập tin nhắn'))).toBeGreaterThan(160);
  expect(await width(page.getByTestId('thread-title'))).toBeGreaterThan(110);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
