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

// Lúc nối lại, máy chủ trả thêm tin ngay trước mốc, nên trang tin cũ kế tiếp có thể toàn tin đã có.
test('kéo lên mà trang tin cũ toàn tin đã có: tải tiếp tới khi thấy tin cũ hơn', async ({ page, browser }) => {
  const { ctx, conv } = await longThread(page, browser);
  const shown = (await (await page.request.get(`/api/conversations/${conv.id}/messages?limit=30`)).json()) as object;
  let pages = 0;
  await page.route('**/messages?*cursor=*', (r) => {
    if (pages++) return r.continue();
    return r.fulfill({ json: { ...shown, nextCursor: new URL(r.request().url()).searchParams.get('cursor') } });
  });
  const count = await page.getByTestId('message').count();
  await scrollerOf(page).evaluate((el) => (el.scrollTop = 20));
  await expect.poll(() => page.getByTestId('message').count()).toBeGreaterThan(count);
  expect(pages).toBeGreaterThan(1);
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
  const text = `kem anh ${Date.now()} ${'rất dài '.repeat(120)}`;
  await scrollerOf(page).evaluate((el) => (el.scrollTop = 300));
  await page.getByTestId('file-input').setInputFiles({ name: 'anh.png', mimeType: 'image/png', buffer: PNG });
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
  await menuOf(student, text).click();
  await expect(student.getByRole('menuitem', { name: 'Chuyển tiếp' })).toBeVisible();
  await expect(student.getByRole('menuitem', { name: 'Trả lời' })).toHaveCount(0);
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

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const sectionConv = async (page: Page) =>
  ((await (await page.request.get('/api/conversations?limit=100')).json()) as { items: Conv[] }).items.find((c) => c.type === 'SECTION')!;

test('mở hội thoại nhiều ảnh: luôn ở tin mới nhất, cả cửa sổ nổi thu nhỏ rồi mở lại; ảnh đang về mà cuộn lên thì đứng yên chỗ đọc', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  const tag = `nhieu-anh-${Date.now()}`;
  for (let i = 0; i < 10; i++) {
    const up = await page.request.post('/api/uploads', { multipart: { file: { name: `a${i}.png`, mimeType: 'image/png', buffer: PNG } } });
    await post(page, conv.id, `${tag}-${i}.`, { attachmentIds: [((await up.json()) as { id: string }).id] });
  }
  let wait = (i: number) => i * 12;
  let n = 0;
  await page.route('**/api/attachments/*/content', async (r) => {
    await new Promise((ok) => setTimeout(ok, wait(n++ % 10)));
    await r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220"/>' });
  });
  const loaded = (box: Locator) =>
    expect.poll(() => box.locator('img[alt^=a]').evaluateAll((l) => l.length >= 10 && l.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true);
  for (let i = 0; i < 4; i++) {
    await page.goto(`/chat/${conv.id}`);
    await loaded(scrollerOf(page));
    await page.waitForTimeout(200);
    expect(await toEnd(page), `lần ${i + 1}`).toBe(0);
  }

  // Đang chờ ảnh mà người dùng cuộn lên: không kéo về cuối nữa.
  wait = () => 1500;
  await page.goto(`/chat/${conv.id}`);
  await expect(message(page, `${tag}-9.`)).toBeInViewport();
  await scrollerOf(page).hover();
  await page.mouse.wheel(0, -500);
  await loaded(scrollerOf(page));
  await page.waitForTimeout(200);
  expect(await toEnd(page)).toBeGreaterThan(300);

  wait = (i) => i * 12;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Đoạn chat/ }).click();
  await page.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
  const dock = page.getByTestId('chat-dock');
  for (let i = 0; i < 3; i++) {
    await loaded(dock);
    await page.waitForTimeout(200);
    expect(
      await dock.getByTestId('message').last().evaluate((el) => {
        const box = el.closest('[class*=overflow-y-auto]')!;
        return Math.round(box.scrollHeight - box.scrollTop - box.clientHeight);
      }),
      `cửa sổ nổi, lần ${i + 1}`,
    ).toBe(0);
    await dock.getByRole('button', { name: /^Thu nhỏ/ }).click();
    await expect(dock.getByTestId('message')).toHaveCount(0);
    await dock.getByRole('button', { name: 'Mở rộng cửa sổ chat' }).click();
  }
});

test('tin đang chờ gửi lại thì tin sau trong cùng hội thoại phải đợi; tin bị từ chối hẳn thì không chặn', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  const tag = `thu-tu-${Date.now()}`;
  /** Máy chủ giả trả lời lỗi này cho tin có chữ này. */
  let reject = { text: `${tag} hai`, code: 'INTERNAL' };
  await page.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      const ack = /^42(\d+)\["message:send"/.exec(String(m));
      if (ack && String(m).includes(reject.text)) ws.send(`43${ack[1]}[${JSON.stringify({ ok: false, code: reject.code, message: 'Lỗi thử.' })}]`);
      else server.send(m);
    });
  });
  await page.goto(`/chat/${conv.id}`);
  await page.waitForTimeout(1500);
  await send(page, `${tag} một`);
  await expect(message(page, `${tag} một`)).toBeVisible();
  await send(page, `${tag} hai`);
  await page.waitForTimeout(300);
  await send(page, `${tag} ba`);
  await page.waitForTimeout(500);
  await expect(page.getByTestId('pending-message')).toHaveCount(2);
  reject = { text: `${tag} bốn`, code: 'FORBIDDEN' };
  await expect(page.getByTestId('pending-message')).toHaveCount(0, { timeout: 15_000 });
  const { items } = (await (await page.request.get(`/api/conversations/${conv.id}/messages?limit=5`)).json()) as { items: { body: string; createdAt: string }[] };
  const sent = items.filter((m) => m.body.startsWith(tag)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  expect(sent.map((m) => m.body.slice(tag.length + 1))).toEqual(['một', 'hai', 'ba']);

  await send(page, `${tag} bốn`);
  await expect(page.getByTestId('pending-message').getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await send(page, `${tag} năm`);
  await expect(message(page, `${tag} năm`)).toBeVisible();
});

/** Micro giả: ghi được một đoạn ngắn. */
const fakeMic = (page: Page) =>
  page.addInitScript(() => {
    class Recorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      ondataavailable?: (e: { data: Blob }) => void;
      onstop?: () => void;
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        setTimeout(() => {
          this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4])]) });
          this.onstop?.();
        });
      }
    }
    Object.assign(window, { MediaRecorder: Recorder });
    navigator.mediaDevices.getUserMedia = async () => new MediaStream();
  });

test('ghi âm gửi lúc mất mạng: giữ bản ghi, có "Thử lại" và "Bỏ"; đổi hội thoại rồi quay lại vẫn còn', async ({ page }) => {
  await fakeMic(page);
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  await page.goto('/chat');
  await page.locator(`a[href="/chat/${conv.id}"]`).click();
  const mic = page.getByRole('button', { name: 'Ghi âm tin nhắn thoại' });
  const record = async () => {
    await mic.click();
    await page.getByRole('button', { name: 'Gửi tin nhắn thoại' }).click();
  };
  // Máy chủ chê tệp ghi âm giả, nên lượt tải được thì đổi thành một ảnh thật.
  const name = `ghi-am-${Date.now()}.png`;
  const upload = () => page.request.post('/api/uploads', { multipart: { file: { name, mimeType: 'image/png', buffer: PNG } } });
  const sent = page.getByTestId('message').getByRole('img', { name });
  let uploads = 0;
  let works = false;
  await page.route('**/api/uploads', async (r) => {
    uploads++;
    return works
      ? r.fulfill({ json: await (await upload()).json() })
      : r.abort();
  });
  const retry = page.getByRole('button', { name: 'Thử lại' });
  await record();
  await expect(page.getByText('Tin nhắn thoại chưa gửi được. Không kết nối được máy chủ.')).toBeVisible();
  await expect(retry).toBeInViewport({ ratio: 1 });
  await expect(mic, 'ghi tiếp thì mất bản đang giữ').toBeDisabled();
  await page.getByRole('button', { name: 'Bỏ', exact: true }).click();
  await expect(retry).toHaveCount(0);
  await expect(mic).toBeEnabled();

  await record();
  await expect(retry).toBeVisible();
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await page.locator(`a[href="/chat/${conv.id}"]`).click();
  await expect(retry).toBeVisible();
  // Chữ thì vẫn gõ và gửi được trong lúc đó.
  const text = `xen-giua-${Date.now()}`;
  await send(page, text);
  await expect(message(page, text)).toBeVisible();
  await expect(retry).toBeVisible();
  works = true;
  uploads = 0;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(sent).toHaveCount(1);
  expect(uploads).toBe(1);

  // Hỏng, rời đi, có mạng rồi quay lại: tự gửi tiếp, đúng một lần.
  works = false;
  await record();
  await expect(retry).toBeVisible();
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  works = true;
  uploads = 0;
  await page.locator(`a[href="/chat/${conv.id}"]`).click();
  await expect(sent).toHaveCount(2);
  await page.waitForTimeout(1000);
  await expect(sent).toHaveCount(2);
  await expect(retry).toHaveCount(0);
  expect(uploads).toBe(1);
});

test('gửi ghi âm, bỏ ghi âm, thu hồi tin: tiêu điểm không rơi về đầu trang', async ({ page }) => {
  await fakeMic(page);
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  const text = `thu-hoi-${Date.now()}`;
  await post(page, conv.id, text);
  await page.goto(`/chat/${conv.id}`);
  await page.route('**/api/uploads', () => undefined);
  const mic = page.getByRole('button', { name: 'Ghi âm tin nhắn thoại' });
  for (const name of ['Bỏ bản ghi âm', 'Gửi tin nhắn thoại']) {
    await mic.click();
    await page.getByRole('button', { name }).click();
    await expect(mic, name).toBeFocused();
  }
  await page.getByRole('button', { name: 'Ngừng tải' }).click();
  await expect(mic).toBeFocused();

  await menuOf(page, text).click();
  await page.getByRole('menuitem', { name: 'Thu hồi' }).click();
  await page.getByRole('dialog', { name: 'Thu hồi tin nhắn?' }).getByRole('button', { name: 'Thu hồi' }).click();
  await expect(message(page, text)).toHaveCount(0);
  await expect(page.getByLabel('Nhập tin nhắn')).toBeFocused();
});

test('mở "⋯" đúng lúc tin mới đang đẩy danh sách lên: menu nằm ngay cạnh nút, trong màn hình', async ({ page, browser }) => {
  const { ctx, lecturer, conv, tag } = await longThread(page, browser);
  const at = page.evaluate(
    (sel) =>
      new Promise<{ gap: number; top: number; bottom: number }>((done) => {
        const list = document.querySelector('[data-testid=message-list]')!;
        const seen = new MutationObserver(() => {
          if (!list.textContent!.includes(`${sel}-day.`)) return;
          seen.disconnect();
          setTimeout(() => {
            const row = [...list.querySelectorAll('[data-testid=message]')].find((m) => m.textContent!.includes(`${sel}-44.`))!;
            const button = row.querySelector<HTMLElement>('[aria-haspopup=menu]')!;
            button.click();
            requestAnimationFrame(() => {
              const menu = document.querySelector<HTMLElement>('[role=menu]')!;
              menu.getAnimations().forEach((a) => a.finish());
              const [m, b] = [menu.getBoundingClientRect(), button.getBoundingClientRect()];
              done({ gap: Math.round(Math.max(b.top - m.bottom, m.top - b.bottom)), top: m.top, bottom: m.bottom });
            });
          }, 40);
        });
        seen.observe(list, { childList: true, subtree: true });
      }),
    tag,
  );
  await post(lecturer, conv.id, `${tag}-day. ${'dòng dài hơn '.repeat(25)}`);
  const { gap, top, bottom } = await at;
  expect(gap).toBe(8);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThanOrEqual(800);
  await ctx.close();
});

test('bình chọn có lựa chọn dài ở 375px: chữ không chạm viền nút, dấu tích giữ nguyên cỡ', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  const long = `Chiều thứ bảy tuần sau ở thư viện, mang theo máy tính và bản in ${'đề cương '.repeat(4)}`.trim();
  const res = await page.request.post(`/api/conversations/${conv.id}/polls`, { data: { question: `Họp lúc nào ${Date.now()}`, options: [long, 'Tối'] } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.goto(`/chat/${conv.id}`);
  const option = page.getByTestId('poll-card').last().getByRole('button', { name: /^Chiều thứ bảy/ });
  await option.click();
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  const [button, icon, label] = [await option.boundingBox(), await option.locator('svg').boundingBox(), await option.locator('span').nth(1).boundingBox()];
  expect(icon!.width).toBe(18);
  expect(label!.y - button!.y).toBeGreaterThanOrEqual(8);
  expect(button!.y + button!.height - label!.y - label!.height).toBeGreaterThanOrEqual(8);
});

test('cửa sổ nổi: đang đọc phía trên, thu nhỏ rồi mở lại vẫn ở chỗ đang đọc; đang ở cuối thì vẫn ở cuối', async ({ page, browser }) => {
  const { ctx } = await longThread(page, browser);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: /^Đoạn chat/ }).click();
  await page.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
  const dock = page.getByTestId('chat-dock');
  await expect(dock.getByTestId('message').last()).toBeInViewport();
  await page.waitForTimeout(500);
  const box = () =>
    dock.getByTestId('message').first().evaluate((el) => {
      const s = el.closest('[class*=overflow-y-auto]')!;
      return { top: Math.round(s.scrollTop), end: Math.round(s.scrollHeight - s.scrollTop - s.clientHeight) };
    });
  const again = async () => {
    await dock.getByRole('button', { name: /^Thu nhỏ/ }).click();
    await expect(dock.getByTestId('message')).toHaveCount(0);
    await dock.getByRole('button', { name: 'Mở rộng cửa sổ chat' }).click();
    await page.waitForTimeout(300);
  };
  await dock.getByTestId('message').last().hover();
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(400);
  const { top, end } = await box();
  expect(end).toBeGreaterThan(300);
  for (let i = 0; i < 2; i++) {
    await again();
    expect(Math.abs((await box()).top - top), `lần ${i + 1}`).toBeLessThan(3);
  }
  const at = (await dock.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.wheel(0, 5000);
  await expect.poll(async () => (await box()).end).toBeLessThan(2);
  await again();
  expect((await box()).end).toBeLessThan(2);
  await ctx.close();
});

test('ảnh đang về mà cuộn lên rất chậm: không bị kéo về cuối; cuộn về sát cuối thì bám lại', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const conv = await sectionConv(page);
  const tag = `cuon-cham-${Date.now()}`;
  for (let i = 0; i < 6; i++) {
    const up = await page.request.post('/api/uploads', { multipart: { file: { name: `c${i}.png`, mimeType: 'image/png', buffer: PNG } } });
    await post(page, conv.id, `${tag}-${i}.`, { attachmentIds: [((await up.json()) as { id: string }).id] });
  }
  await post(page, conv.id, `${tag}-dai. ${'Dòng dài để có chỗ cuộn. '.repeat(60)}`);
  let n = 0;
  await page.route('**/api/attachments/*/content', async (r) => {
    await new Promise((ok) => setTimeout(ok, 1500 + 250 * n++));
    await r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="220"/>' });
  });
  await page.goto(`/chat/${conv.id}`);
  await expect(message(page, `${tag}-dai.`)).toBeVisible();
  const list = scrollerOf(page);
  await list.hover();
  // Mỗi lần 6px, lúc ảnh đang về: vẫn chưa ra khỏi vùng 80px sát cuối.
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, -6);
    await page.waitForTimeout(60);
  }
  const left = await message(page, `${tag}-dai.`).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  await expect
    .poll(() => list.locator('img[alt^=c]').evaluateAll((l) => l.length >= 6 && l.every((i) => (i as HTMLImageElement).naturalWidth > 0)), { timeout: 15_000 })
    .toBe(true);
  await page.waitForTimeout(300);
  expect(await toEnd(page)).toBeGreaterThan(20);
  const now = await message(page, `${tag}-dai.`).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  expect(Math.abs(now - left)).toBeLessThan(3);

  await page.mouse.wheel(0, 30);
  await page.waitForTimeout(200);
  await post(page, conv.id, `${tag}-moi.`);
  await expect(message(page, `${tag}-moi.`)).toBeInViewport();
  await expect.poll(() => toEnd(page)).toBe(0);
});

for (const [how, hide] of [
  ['người gửi thu hồi', async (student: Page, _: Page, text: string) => {
    await menuOf(student, text).first().click();
    await student.getByRole('menuitem', { name: 'Thu hồi' }).click();
    await student.getByRole('dialog', { name: 'Thu hồi tin nhắn?' }).getByRole('button', { name: 'Thu hồi' }).click();
  }],
  ['điều hành viên ẩn', async (_: Page, mod: Page, __: string, id: string) => {
    await loginDemo(mod, 'sv2@demo.test');
    expect((await mod.request.post('/api/reports', { data: { targetType: 'MESSAGE', targetId: id, reason: 'Thử ẩn tin' } })).ok()).toBeTruthy();
    await loginDemo(mod, 'mod@demo.test');
    const { items } = (await (await mod.request.get('/api/moderation/reports?status=OPEN&limit=50')).json()) as { items: { id: string; targetId: string }[] };
    expect((await mod.request.post(`/api/moderation/reports/${items.find((r) => r.targetId === id)!.id}/hide`, { data: {} })).ok()).toBeTruthy();
  }],
  ['người gửi thu hồi lúc máy kia mất mạng', async (student: Page, _: Page, text: string, id: string, other: Page) => {
    // Một tin đã cũ hơn tin cuối quá 5 giây, một tin chính là tin cuối.
    await student.waitForTimeout(5500);
    const last = await student.request.post(`/api/conversations/${student.url().split('/').pop()}/messages`, { data: { clientId: crypto.randomUUID(), body: `${text} cuối` } });
    await expect(message(other, `${text} cuối`)).toHaveCount(1);
    await other.context().setOffline(true);
    for (const gone of [id, ((await last.json()) as { id: string }).id])
      expect((await student.request.delete(`/api/messages/${gone}`)).ok()).toBeTruthy();
    await student.waitForTimeout(500);
    await other.context().setOffline(false);
  }],
] as [string, (student: Page, mod: Page, text: string, id: string, other: Page) => Promise<void>][])
  test(`${how}: chữ của tin mất khỏi thanh ghim, câu đang trả lời, phần trích và danh sách ở cả hai máy, kể cả cửa sổ nổi`, async ({ browser, page: mod }) => {
    const { sCtx, lCtx, student, lecturer, conv } = await twoUsers(browser);
    const text = `Tin bí mật ${Date.now()}`;
    const sent = await student.request.post(`/api/conversations/${conv.id}/messages`, { data: { clientId: crypto.randomUUID(), body: text } });
    const { id } = (await sent.json()) as { id: string };
    await lecturer.setViewportSize({ width: 1280, height: 800 });
    await lecturer.goto('/');
    await lecturer.getByRole('button', { name: /^Đoạn chat/ }).click();
    await lecturer.getByRole('dialog', { name: /^Đoạn chat/ }).getByRole('listitem').first().getByRole('button').click();
    await menuOf(lecturer, text).click();
    await lecturer.getByRole('menuitem', { name: 'Trả lời' }).click();
    await menuOf(lecturer, text).click();
    await lecturer.getByRole('menuitem', { name: 'Ghim', exact: true }).click();
    await expect(student.getByTestId('pinned-bar')).toContainText(text);
    await expect(student.getByText(text)).toHaveCount(3); // tin, thanh ghim, danh sách hội thoại
    await post(lecturer, conv.id, 'Trả lời tin đó', { replyToId: id });
    await expect(lecturer.getByText(text)).toHaveCount(4); // tin, thanh ghim, câu đang trả lời, phần trích

    await hide(student, mod, text, id, lecturer);
    await expect(student.getByText(text)).toHaveCount(0, { timeout: 15_000 });
    await expect(lecturer.getByText(text)).toHaveCount(0, { timeout: 15_000 });
    await sCtx.close();
    await lCtx.close();
  });

test('kết quả tìm tin nhắn đang mở mà tin bị thu hồi thì mất luôn', async ({ browser }) => {
  const { sCtx, lCtx, student, lecturer, conv } = await twoUsers(browser);
  const text = `timthuhoi${Date.now()}`;
  const sent = await student.request.post(`/api/conversations/${conv.id}/messages`, { data: { clientId: crypto.randomUUID(), body: text } });
  const { id } = (await sent.json()) as { id: string };
  await lecturer.goto(`/search?q=${text}`);
  const hit = lecturer.getByRole('main').getByRole('link').filter({ hasText: text });
  await expect(hit).toHaveCount(1);
  await lecturer.waitForTimeout(1000);
  expect((await student.request.delete(`/api/messages/${id}`)).ok()).toBeTruthy();
  await expect(hit).toHaveCount(0);
  await sCtx.close();
  await lCtx.close();
});
