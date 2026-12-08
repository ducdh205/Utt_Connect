import { expect, test } from '@playwright/test';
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

test('chụp chat và chat-thread', async ({ page }) => {
  mkdirSync(DIR, { recursive: true });
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
  const section = items.find((c) => c.type === 'SECTION');
  if (!section) throw new Error('Không có hội thoại lớp để chụp.');
  await page.request.post(`/api/conversations/${section.id}/messages`, { data: { clientId: 'shot-1', body: 'Bài 3 nộp ở đâu ạ?' } });
  await page.goto('/chat');
  await expect(page.getByTestId('conversation-item').first()).toBeVisible();
  await page.screenshot({ path: join(DIR, 'chat.png'), fullPage: true });
  await page.goto(`/chat/${section.id}`);
  await expect(page.getByTestId('message').first()).toBeVisible();
  await page.screenshot({ path: join(DIR, 'chat-thread.png') });
});

test('chụp notifications và class-announcements', async ({ page }) => {
  mkdirSync(DIR, { recursive: true });
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/notifications');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: join(DIR, 'notifications.png'), fullPage: true });
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string; sectionId: string }[] };
  const ann = items.find((c) => c.type === 'ANNOUNCEMENT');
  if (!ann) throw new Error('Không có kênh thông báo để chụp.');
  await page.goto(`/classes/${ann.sectionId}?tab=announcements`);
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: join(DIR, 'class-announcements.png'), fullPage: true });
});

test('chụp course-documents và class-documents', async ({ page }) => {
  mkdirSync(DIR, { recursive: true });
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const title = 'Đề cương ôn tập (mẫu)';
  const existing = (await (await page.request.get(`/api/courses/${items[0].course.id}/documents`)).json()) as { items: { title: string }[] };
  if (!existing.items.some((d) => d.title === title)) {
    const up = await page.request.post('/api/documents', {
      multipart: {
        file: { name: 'de-cuong.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n') },
        title,
        courseId: items[0].course.id,
        sectionId: items[0].id,
        visibility: 'COURSE',
      },
    });
    if (!up.ok()) throw new Error(`Tải tài liệu mẫu thất bại: ${up.status()}`);
  }
  await page.goto(`/courses/${items[0].course.id}`);
  await expect(page.getByTestId('document-item').first()).toBeVisible();
  await page.screenshot({ path: join(DIR, 'course-documents.png'), fullPage: true });
  await page.goto(`/classes/${items[0].id}?tab=documents`);
  await expect(page.getByTestId('document-item').first()).toBeVisible();
  await page.screenshot({ path: join(DIR, 'class-documents.png'), fullPage: true });
});
