import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginDemo } from './helpers';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Chụp các trang chính vào e2e/screenshots/ để người dùng xem: mỗi trang bốn ảnh (375 và 1280px, sáng và tối).
const PAGES: { name: string; path: string; auth: boolean; as?: string }[] = [
  { name: 'login', path: '/login', auth: false },
  { name: 'feed', path: '/', auth: true },
  { name: 'classes', path: '/classes', auth: true },
  { name: 'calendar', path: '/calendar', auth: true, as: 'gv1@demo.test' },
  { name: 'admin', path: '/admin', auth: true, as: 'admin@demo.test' },
  { name: 'settings', path: '/settings', auth: true },
  { name: 'moderation', path: '/moderation', auth: true, as: 'mod@demo.test' },
  { name: 'market', path: '/market', auth: true, as: 'sv2@demo.test' },
  { name: 'community', path: '/community', auth: true },
  { name: 'groups', path: '/groups', auth: true },
  { name: 'notifications', path: '/notifications', auth: true },
];
const DIR = join(__dirname, 'screenshots');

test.use({ isMobile: false, hasTouch: false });

/**
 * Chụp trang đang mở ở hai cỡ màn hình, sáng và tối. Cả trang thì kéo khung nhìn dài bằng trang, để thanh dưới nằm ở đáy
 * chứ không cắt ngang giữa ảnh. Có `part` thì chỉ chụp một màn hình, cuộn tới phần đó trước.
 */
async function shoot(page: Page, name: string, fullPage = true, part?: Locator) {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    if (fullPage) {
      await page.waitForTimeout(300);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height: Math.min(height, 2400) });
    }
    if (part) {
      await part.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForTimeout(1500);
    }
    for (const [colorScheme, look] of [['light', 'sang'], ['dark', 'toi']] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(DIR, `${name}-${width}-${look}.png`) });
    }
  }
}

/** Bài mẫu cho ảnh chụp bảng tin (chỉ tạo khi bảng tin chưa có bài mẫu). */
async function seedFeedPosts(page: Page) {
  const marker = 'Chào các bạn K66';
  const cur = (await (await page.request.get('/api/feed?limit=50')).json()) as { items: { body: string }[] };
  if (cur.items.some((p) => p.body.startsWith(marker))) return;
  const png = readFileSync(join(__dirname, '../frontend/public/icons/icon-512.png'));
  const up = await page.request.post('/api/uploads', { multipart: { file: { name: 'anh.png', mimeType: 'image/png', buffer: png } } });
  const img = (await up.json()) as { id: string };
  const posts = [
    { topic: 'QA', body: 'Bài 3 môn Cơ sở dữ liệu nộp ở đâu vậy mọi người?' },
    { topic: 'EVENT', body: 'Thứ Bảy này khoa tổ chức ngày hội việc làm tại hội trường A.\nAi đi thì đăng ký nhé!', imageIds: [img.id] },
    { topic: 'STUDY', body: marker + ', mình lập nhóm ôn thi giữa kỳ, bạn nào cần thì nhắn mình.' },
  ];
  for (const post of posts) await page.request.post('/api/posts', { data: post });
}

/** Một báo cáo mẫu để ảnh chụp hàng đợi không trống (chỉ tạo khi hàng đợi đang trống). */
async function seedReport(page: Page) {
  const queue = (await (await page.request.get('/api/moderation/reports?status=OPEN')).json()) as { items: unknown[] };
  if (queue.items.length > 0) return;
  const author = await page.context().browser()!.newContext();
  const ap = await author.newPage();
  await loginDemo(ap, 'sv1@demo.test');
  const post = (await (await ap.request.post('/api/posts', { data: { topic: 'LIFE', body: 'Bán sách giáo trình giá rẻ, liên hệ số 09xx xxx xxx (bài mẫu để báo cáo)' } })).json()) as { id: string };
  await author.close();
  const reporter = await page.context().browser()!.newContext();
  const rp = await reporter.newPage();
  await loginDemo(rp, 'sv2@demo.test');
  await rp.request.post('/api/reports', { data: { targetType: 'POST', targetId: post.id, reason: 'Quảng cáo, nghi lừa đảo' } });
  await reporter.close();
}

for (const p of PAGES) {
  test(`chụp ${p.name}`, async ({ page }) => {
    if (p.auth) await loginDemo(page, p.as);
    if (p.name === 'feed') await seedFeedPosts(page);
    if (p.name === 'moderation') await seedReport(page);
    await page.goto(p.path);
    await page.waitForLoadState('networkidle');
    await shoot(page, p.name);
  });
}

test('chụp landing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  // Phần dưới chỉ hiện ra khi cuộn tới, và khung trời đổi theo mốc đang đọc, nên mỗi phần chụp một màn hình.
  const parts = page.locator('h1, #ngay article h3, #ai h2, footer');
  await page.waitForTimeout(3000);
  for (let i = 0; i < (await parts.count()); i++) await shoot(page, `landing-${i + 1}`, false, parts.nth(i));
});

test('chụp pending', async ({ page }) => {
  await loginDemo(page);
  await page.route('**/api/me', (r) => r.fulfill({ json: { id: 'x', status: 'PENDING' } }));
  await page.goto('/pending');
  await page.waitForLoadState('networkidle');
  await shoot(page, 'pending');
});

test('chụp group và profile', async ({ page }) => {
  await loginDemo(page);
  await seedFeedPosts(page);
  const { id: me } = (await (await page.request.get('/api/me')).json()) as { id: string };
  const q = encodeURIComponent('Ôn thi Nhập môn công nghệ phần mềm');
  const groups = (await (await page.request.get(`/api/groups?q=${q}`)).json()) as { items: { id: string }[] };
  for (const [name, path] of [['group', `/groups/${groups.items[0].id}`], ['profile', `/u/${me}`]]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await shoot(page, name);
  }
});

test('chụp class-detail', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}`);
  await page.waitForLoadState('networkidle');
  await shoot(page, 'class-detail');
});

test('chụp chat và chat-thread', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
  const section = items.find((c) => c.type === 'SECTION');
  if (!section) throw new Error('Không có hội thoại lớp để chụp.');
  await page.request.post(`/api/conversations/${section.id}/messages`, { data: { clientId: 'shot-1', body: 'Bài 3 nộp ở đâu ạ?' } });
  await page.goto('/chat');
  await expect(page.getByTestId('conversation-item').first()).toBeVisible();
  await shoot(page, 'chat');
  await page.goto(`/chat/${section.id}`);
  await expect(page.getByTestId('message').first()).toBeVisible();
  await shoot(page, 'chat-thread', false);
});

test('chụp class-announcements', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string; sectionId: string }[] };
  const ann = items.find((c) => c.type === 'ANNOUNCEMENT');
  if (!ann) throw new Error('Không có kênh thông báo để chụp.');
  await page.goto(`/classes/${ann.sectionId}?tab=announcements`);
  await page.waitForLoadState('networkidle');
  await shoot(page, 'class-announcements');
});

test('chụp course-documents và class-documents', async ({ page }) => {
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
  await shoot(page, 'course-documents');
  await page.goto(`/classes/${items[0].id}?tab=documents`);
  await expect(page.getByTestId('document-item').first()).toBeVisible();
  await shoot(page, 'class-documents');
});

test('chụp course-assistant (trợ lý AI trả lời từ tài liệu đã seed)', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { course: { id: string; code: string } }[] };
  const course = items.find((s) => s.course.code === 'INT1340')!.course;
  await page.goto(`/courses/${course.id}?tab=assistant`);
  await page.getByLabel('Câu hỏi của bạn').fill('Mô hình thác nước gồm những giai đoạn nào?');
  await page.getByRole('button', { name: 'Hỏi' }).click();
  await expect(page.getByTestId('assistant-source').first()).toBeVisible({ timeout: 20_000 });
  await shoot(page, 'course-assistant');
});
