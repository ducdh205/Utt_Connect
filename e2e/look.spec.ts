import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

/** Mở trang đăng nhập với giao diện đã chọn sẵn. */
async function openLogin(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => localStorage.setItem('utt-theme', t), theme);
  await page.goto('/login');
}

/** Cặp [chữ, nền] theo tên biến CSS; mọi cặp phải đạt WCAG AA. */
const PAIRS = [
  ...['ink', 'muted', 'info', 'bad', 'ok', 'accent-ink'].flatMap((fg) => [
    [fg, 'surface'],
    [fg, 'canvas'],
  ]),
  ['on-accent', 'accent'],
  ['on-brand', 'brand'],
  ...['study', 'life', 'qa', 'event', 'other'].map((t) => ['ink', `t-${t}`]),
  ...['cov1', 'cov1-2', 'cov2', 'cov2-2', 'cov3', 'cov3-2'].map((c) => ['white', c]),
];

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const [theme, bg] of [
  ['light', 'rgb(242, 242, 248)'],
  ['dark', 'rgb(17, 16, 26)'],
] as const) {
  test(`giao diện ${theme}: đúng màu nền, mọi cặp chữ và nền đạt tương phản 4,5:1`, async ({ page }) => {
    await openLogin(page, theme);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(bg);

    const colors = await page.evaluate((names) => {
      const probe = document.body.appendChild(document.createElement('i'));
      return Object.fromEntries(
        names.map((name) => {
          probe.style.backgroundColor = `var(--${name})`;
          return [name, getComputedStyle(probe).backgroundColor];
        }),
      );
    }, [...new Set(PAIRS.flat())]);
    for (const [fg, on] of PAIRS) {
      // Biến chưa khai báo thì ra rgba(0, 0, 0, 0).
      for (const name of [fg, on]) expect(colors[name], `--${name}`).toMatch(/^rgb\(/);
      const [a, b] = [fg, on].map((name) => luminance(colors[name].match(/\d+/g)!.map(Number)));
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      expect(ratio, `${fg} trên ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });
}

test('phông có dấu tiếng Việt nằm trong dự án, không gọi mạng ngoài', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    const { protocol, hostname } = new URL(r.url());
    if (protocol.startsWith('http') && hostname !== 'localhost') outside.push(r.url());
  });
  await openLogin(page, 'light');
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?hankenVi/);
  // Phông Latin chỉ được tải khi phông Việt đứng trước không giành mất chữ của nó.
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
  });
  expect(loaded.some((f) => f.includes('hankenVi'))).toBe(true);
  expect(loaded.some((f) => f.includes('hankenLatin'))).toBe(true);
  expect(outside).toEqual([]);
});

test('máy đặt giảm chuyển động: mọi hiệu ứng về 0 giây', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLogin(page, 'light');
  const times = await page.evaluate(() => {
    const el = document.body.appendChild(document.createElement('i'));
    el.style.cssText = 'animation: x 1s 1s; transition: opacity 1s';
    const s = getComputedStyle(el);
    return [s.animationDuration, s.animationDelay, s.transitionDuration];
  });
  expect(times).toEqual(['0s', '0s', '0s']);
});

test('máy để sáng, chọn "Tối": trang và thanh trình duyệt đổi ngay, tải lại vẫn tối', async ({ page }) => {
  const bar = page.locator('meta[name=theme-color]');
  await loginDemo(page);
  await page.goto('/settings');
  await expect(bar).toHaveAttribute('content', '#fff');
  await page.getByRole('radio', { name: 'Tối' }).click();
  await expect(bar).toHaveAttribute('content', '#1b1a28');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 26)');
  await page.reload();
  await expect(bar).toHaveAttribute('content', '#1b1a28');
});
