import { expect, test, type Browser, type Page } from '@playwright/test';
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
