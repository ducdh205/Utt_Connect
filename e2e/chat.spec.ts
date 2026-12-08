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
