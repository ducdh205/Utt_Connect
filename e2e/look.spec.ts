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
  // Chữ gợi ý trong ô gõ nền xám.
  ['muted', 'hover'],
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
  await page.goto('/settings/appearance');
  await expect(bar).toHaveAttribute('content', '#fff');
  await page.getByRole('radio', { name: 'Tối' }).click();
  await expect(bar).toHaveAttribute('content', '#1b1a28');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 26)');
  await page.reload();
  await expect(bar).toHaveAttribute('content', '#1b1a28');
});

for (const theme of ['light', 'dark'] as const) {
  test(`giao diện ${theme}: chữ gợi ý trong ô gõ đạt tương phản 4,5:1`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript((t) => localStorage.setItem('utt-theme', t), theme);
    await loginDemo(page);
    const { items } = (await (await page.request.get('/api/conversations')).json()) as { items: { id: string }[] };
    for (const path of ['/', '/groups', '/search', `/chat/${items[0].id}`]) {
      await page.goto(path);
      const fields = page.locator('input[placeholder], textarea[placeholder]').filter({ visible: true });
      await expect(fields.nth(path === '/' ? 0 : 1)).toBeVisible();
      if (path === '/') {
        await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
        await expect(page.getByRole('dialog').getByLabel('Nội dung')).toBeVisible();
      }
      const found = await fields.evaluateAll((els) =>
        els.map((el) => {
          // Tô lần lượt các lớp nền rồi tới màu chữ lên một điểm ảnh, để tính đúng cả màu trong suốt.
          const cv = document.createElement('canvas').getContext('2d')!;
          const paint = (color: string) => {
            cv.fillStyle = color;
            cv.fillRect(0, 0, 1, 1);
            return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3);
          };
          const layers: string[] = [];
          for (let p: Element | null = el; p; p = p.parentElement) layers.unshift(getComputedStyle(p).backgroundColor);
          const bg = layers.map(paint).at(-1)!;
          const style = getComputedStyle(el, '::placeholder');
          return { text: (el as HTMLInputElement).placeholder, opacity: style.opacity, bg, fg: paint(style.color) };
        }),
      );
      for (const { text, opacity, bg, fg } of found) {
        const [a, b] = [luminance(fg), luminance(bg)];
        expect(opacity, text).toBe('1');
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), `${path}: ${text}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}

for (const [width, size] of [
  [320, '100%'],
  [375, '200%'],
] as const) {
  test(`cài đặt thông báo ${width}px, chữ ${size}: không tràn ngang`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginDemo(page);
    // Hai ô giờ chỉ hiện khi đang bật giờ yên lặng.
    await page.route('**/api/me', async (r) =>
      r.fulfill({ json: { ...(await (await r.fetch()).json()), quietFrom: '22:00', quietTo: '06:00' } }),
    );
    await page.goto('/settings/notifications');
    await page.addStyleTag({ content: `html { font-size: ${size} }` });
    await expect(page.getByLabel('Đến')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('chữ phóng to 200% ở 375px: các trang còn lại không tràn ngang, chữ thông báo không xuống dòng từng từ', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 800 });
  await loginDemo(page, 'sv1@demo.test');
  const me = (await (await page.request.get('/api/me')).json()) as { id: string };
  const made = await page.request.post('/api/groups', { data: { name: `Nhóm chữ to ${Date.now()}`, visibility: 'PUBLIC' } });
  const group = `/groups/${((await made.json()) as { id: string }).id}`;
  const post = { data: { topic: 'LIFE', body: `Bài chữ to ${Date.now()}` } };
  const id = ((await (await page.request.post('/api/posts', post)).json()) as { id: string }).id;
  await page.route(/\/api\/notifications\?/, (r) =>
    r.fulfill({ json: { items: [{ id: 'n', type: 'section.closing', payload: { title: 'Nhập môn công nghệ phần mềm sắp đóng', body: 'Còn 14 ngày', url: '/' }, readAt: null, createdAt: new Date().toISOString() }], nextCursor: null, unreadCount: 1 } }),
  );
  await page.route('**/api/pages/p1**', (r) => r.fulfill({ json: { id: 'p1', name: 'Đoàn thanh niên trường', kind: 'CLUB', isAdmin: true } }));
  await page.route('**/api/pages/p1/posts**', (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/pages/p1/events**', (r) =>
    r.fulfill({ json: { items: [{ id: 'e', pageId: 'p1', title: 'Ngày hội việc làm', place: 'Hội trường A', startsAt: '2027-01-01T00:00:00Z', attendeeCount: 3, attending: false }], nextCursor: null } }),
  );
  await page.route('**/members?status=REQUESTED**', (r) =>
    r.fulfill({ json: { items: [{ user: { id: 'u', name: 'Nguyễn Thị Phương Quỳnh' }, role: 'MEMBER', status: 'REQUESTED' }], nextCursor: null } }),
  );
  const fits = async (paths: string[]) => {
    for (const path of paths) {
      await page.goto(path);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
    }
  };
  await fits(['/notifications']);
  expect((await page.getByText('Nhập môn công nghệ').boundingBox())!.width).toBeGreaterThan(180);
  await fits([`/u/${me.id}`]);
  // Ảnh đại diện không trồi lên trên ảnh bìa, chui vào dưới thanh trên.
  const bar = (await page.getByTestId('topbar').boundingBox())!;
  const avatar = (await page.getByTestId('profile-avatar').boundingBox())!;
  expect(avatar.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  // Nút máy ảnh không che gần hết ảnh.
  const camera = (await page.getByRole('button', { name: 'Đổi ảnh đại diện' }).boundingBox())!;
  expect(camera.width).toBeLessThan(avatar.width / 2);
  await fits(['/people?q=nguyen', '/search', '/search?q=nguyen', `/?post=${id}`, '/groups', group, `${group}?tab=about`, `${group}?tab=members`, `${group}?tab=manage`, '/menu', '/settings', '/pages/p1']);
  await loginDemo(page, 'admin@demo.test');
  await page.request.post('/api/reports', { data: { targetType: 'POST', targetId: id, reason: 'Nội dung rác' } });
  await fits(['/moderation', '/admin']);
  await page.getByLabel('Tìm người dùng').fill('nguyen');
  await page.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(page.getByTestId('role-user').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'kết quả tìm người dùng').toBeLessThanOrEqual(375);
});
