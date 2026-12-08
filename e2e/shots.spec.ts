import { test } from '@playwright/test';
import { loginDemo } from './helpers';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Chụp ảnh các trang chính ở 375px vào e2e/screenshots/ để người dùng xem.
const PAGES: { name: string; path: string; auth: boolean; as?: string }[] = [
  { name: 'login', path: '/login', auth: false },
  { name: 'feed', path: '/', auth: true },
  { name: 'classes', path: '/classes', auth: true },
  { name: 'admin', path: '/admin', auth: true, as: 'admin@demo.test' },
  { name: 'settings', path: '/settings', auth: true },
];
const DIR = join(__dirname, 'screenshots');

test.use({ viewport: { width: 375, height: 800 } });

for (const p of PAGES) {
  test(`chụp ${p.name}`, async ({ page }) => {
    mkdirSync(DIR, { recursive: true });
    if (p.auth) await loginDemo(page, p.as);
    await page.goto(p.path);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: join(DIR, `${p.name}.png`), fullPage: true });
  });
}

test('chụp class-detail', async ({ page }) => {
  mkdirSync(DIR, { recursive: true });
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}`);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: join(DIR, 'class-detail.png'), fullPage: true });
});
