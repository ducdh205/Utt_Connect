import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

/**
 * Đo khoảng cách giữa các khung hình khi máy chậm đi 4 lần: 95% khung không quá 17ms, ba lần lấy lần giữa.
 * Chạy riêng một mình; máy đang bận việc khác thì số đo xấu đi mà không phải do trang.
 */
const RUNS = 3;
/** Từ lúc bấm tới lúc này thì mọi thứ đã đứng yên (bìa lớp nở ra 420ms, tin bay lên 320ms, cộng lúc chờ máy chủ). */
const SETTLED = 1500;

type Recorder = Window & { __frames: number[]; __recording: boolean };

async function measure(page: Page, act: () => Promise<unknown>) {
  await page.evaluate(() => {
    const w = window as unknown as Recorder;
    w.__frames = [];
    w.__recording = true;
    const tick = (at: number) => {
      w.__frames.push(at);
      if (w.__recording) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await act();
  const frames = await page.evaluate(() => {
    const w = window as unknown as Recorder;
    w.__recording = false;
    return w.__frames;
  });
  const gaps = frames.slice(1).map((at, i) => at - frames[i]).sort((a, b) => a - b);
  return { p95: gaps[Math.ceil(gaps.length * 0.95) - 1], max: gaps.at(-1)!, slow: gaps.filter((g) => g > 17).length, all: gaps.length };
}

/** `prepare` mở trang rồi trả về việc cần đo. */
async function expectSmooth(page: Page, what: string, prepare: () => Promise<() => Promise<unknown>>) {
  const cdp = await page.context().newCDPSession(page);
  const runs: Awaited<ReturnType<typeof measure>>[] = [];
  for (let i = 0; i < RUNS; i++) {
    const act = await prepare();
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.waitForTimeout(1000);
    runs.push(await measure(page, act));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  const said = runs.map((r) => `95% ≤ ${r.p95.toFixed(1)}ms, lâu nhất ${r.max.toFixed(0)}ms, ${r.slow}/${r.all} khung chậm`).join('; ');
  console.log(`ĐỘ MƯỢT ${what}: ${said}`);
  const median = runs.map((r) => r.p95).sort((a, b) => a - b)[(RUNS - 1) / 2];
  expect(median, said).toBeLessThanOrEqual(17);
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/** Tìm chỗ bấm trước khi đo: `locator.click()` nạp mã của Playwright vào trang, tốn vài chục mili giây không phải của trang. */
async function tapper(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  return async () => {
    await target.page().touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await target.page().waitForTimeout(SETTLED);
  };
}

test('cuộn hết trang giới thiệu vẫn mượt trên máy chậm 4 lần', async ({ page }) => {
  test.setTimeout(180_000);
  const cdp = await page.context().newCDPSession(page);
  await expectSmooth(page, 'cuộn trang giới thiệu', async () => {
    await open(page, '/');
    const yDistance = await page.evaluate(() => innerHeight - document.documentElement.scrollHeight);
    return () => cdp.send('Input.synthesizeScrollGesture', { x: 180, y: 400, yDistance, speed: 1200 });
  });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY), 'đã cuộn tới cuối trang').toBeLessThan(5);
});

test('mở một lớp vẫn mượt trên máy chậm 4 lần', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  await expectSmooth(page, 'mở lớp', async () => {
    await open(page, '/classes');
    return tapper(page.locator('main a[href^="/classes/"]').first());
  });
  await expect(page).toHaveURL(/\/classes\/.+/);
});

test('gửi tin nhắn vẫn mượt trên máy chậm 4 lần', async ({ page }) => {
  await loginDemo(page);
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
  const { id } = items.find((c) => c.type === 'SECTION')!;
  let text = '';
  await expectSmooth(page, 'gửi tin', async () => {
    await open(page, `/chat/${id}`);
    text = `Đo độ mượt ${Date.now()}`;
    await page.getByLabel('Nhập tin nhắn').fill(text);
    return tapper(page.getByRole('button', { name: 'Gửi', exact: true }));
  });
  await expect(page.getByTestId('message').filter({ hasText: text })).toHaveCount(1);
});
