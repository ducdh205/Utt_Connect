import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { join } from 'node:path';
import { loginDemo } from './helpers';

// Kịch bản 7 bước ở mục 7 của utt-connect-plan.md, chạy trên dữ liệu demo đã seed (npm run demo / demo:reset).
// Chạy ở hai project: desktop-1280 và mobile-375 (Pixel 5). Mỗi project chạy lần lượt; các bước ghi dữ liệu
// được viết để chạy lại được ở project thứ hai. Bước 7 lưu trữ lớp KTE1205-01 (không đụng lớp INT1340-01 mà
// các kiểm thử khác dùng); chạy xong nên `npm run demo:reset` để có lại dữ liệu sạch.

const BAD_POST = 'Kiếm tiền online, nhận 500k mỗi ngày';
const FIXTURE = join(__dirname, 'fixtures', 'roster.xlsx');

interface Conv {
  id: string;
  type: string;
  sectionId: string | null;
  readOnly: boolean;
}
interface Section {
  id: string;
  status: string;
  course: { id: string; code: string };
}

test.describe.configure({ mode: 'serial' });

/** Mở một người dùng trong ngữ cảnh riêng, cùng khổ màn hình với project đang chạy. */
async function openAs(browser: Browser, info: TestInfo, email: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const baseURL = info.project.use.baseURL ?? `http://localhost:${process.env.PROXY_PORT ?? '8080'}`;
  const ctx = await browser.newContext({
    baseURL,
    viewport: info.project.use.viewport ?? { width: 375, height: 800 },
    isMobile: info.project.use.isMobile,
    hasTouch: info.project.use.hasTouch,
  });
  const page = await ctx.newPage();
  await loginDemo(page, email);
  return { ctx, page };
}

const json = async <T>(res: import('@playwright/test').APIResponse): Promise<T> => {
  expect(res.ok(), `${res.url()} → ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
};
const conversations = async (page: Page) => (await json<{ items: Conv[] }>(await page.request.get('/api/conversations?limit=100'))).items;
const sections = async (page: Page) => (await json<{ items: Section[] }>(await page.request.get('/api/sections'))).items;
const sendApi = (page: Page, conversationId: string, body: string) =>
  page.request.post(`/api/conversations/${conversationId}/messages`, { data: { clientId: `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`, body } });

/** Hội thoại cùng loại mà cả hai người cùng có. */
async function sharedConv(a: Page, b: Page, type: string): Promise<Conv> {
  const ids = new Set((await conversations(b)).filter((c) => c.type === type).map((c) => c.id));
  const found = (await conversations(a)).find((c) => c.type === type && ids.has(c.id));
  if (!found) throw new Error(`Không có hội thoại ${type} chung (chưa seed? chạy npm run demo:reset).`);
  return found;
}

async function scrollUntilVisible(page: Page, locator: ReturnType<Page['locator']>) {
  for (let i = 0; i < 20 && (await locator.count()) === 0; i++) {
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(400);
  }
}

test('bước 1: admin tải Excel, lớp và nhóm chat hiện ra', async ({ browser }, info) => {
  const admin = await openAs(browser, info, 'admin@demo.test');
  const p = admin.page;
  await p.goto('/admin');
  await expect(p.getByRole('heading', { name: 'Nhập danh sách' })).toBeVisible();
  await p.locator('input[type=file]').setInputFiles(FIXTURE);
  await expect(p.getByTestId('roster-summary')).toHaveText('Tệp có 8 lớp');
  await p.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(p.getByRole('status')).toHaveText('Đã áp dụng danh sách cho 8 lớp.');
  await admin.ctx.close();

  // Giảng viên thấy lớp của mình; sinh viên thấy nhóm chat của lớp (SECTION và ANNOUNCEMENT).
  const gv1 = await openAs(browser, info, 'gv1@demo.test');
  await gv1.page.goto('/classes');
  await expect(gv1.page.getByTestId('section-card')).toHaveCount(2);
  await gv1.ctx.close();
  const sv1 = await openAs(browser, info, 'sv1@demo.test');
  const types = (await conversations(sv1.page)).map((c) => c.type);
  expect(types).toContain('SECTION');
  expect(types).toContain('ANNOUNCEMENT');
  await sv1.page.goto('/chat');
  await expect(sv1.page.getByTestId('conversation-item').first()).toBeVisible();
  await sv1.ctx.close();
});

test('bước 2: gv1 đăng thông báo, sv1 thấy liền không cần tải lại', async ({ browser }, info) => {
  const gv1 = await openAs(browser, info, 'gv1@demo.test');
  const sv1 = await openAs(browser, info, 'sv1@demo.test');
  const ann = await sharedConv(sv1.page, gv1.page, 'ANNOUNCEMENT');
  await sv1.page.goto(`/chat/${ann.id}`);
  await expect(sv1.page.getByTestId('message-list')).toBeVisible();
  await sv1.page.waitForTimeout(1500); // chờ socket nối
  const text = `Thông báo demo ${info.project.name} ${Date.now()}: tuần sau học bù buổi 5 ở phòng A2-301.`;
  expect((await sendApi(gv1.page, ann.id, text)).ok()).toBeTruthy();
  await expect(sv1.page.getByTestId('message').filter({ hasText: text })).toHaveCount(1, { timeout: 10_000 });
  await Promise.all([gv1.ctx.close(), sv1.ctx.close()]);
});

test('bước 3: sv1 và sv2 nhắn tin; gv1 chia nhóm bài tập và đặt hạn nộp', async ({ browser }, info) => {
  const sv1 = await openAs(browser, info, 'sv1@demo.test');
  const sv2 = await openAs(browser, info, 'sv2@demo.test');
  const gv1 = await openAs(browser, info, 'gv1@demo.test');
  const conv = await sharedConv(sv1.page, sv2.page, 'SECTION');
  await sv1.page.goto(`/chat/${conv.id}`);
  await sv2.page.goto(`/chat/${conv.id}`);
  await expect(sv1.page.getByLabel('Nhập tin nhắn')).toBeVisible();
  await expect(sv2.page.getByLabel('Nhập tin nhắn')).toBeVisible();
  await sv1.page.waitForTimeout(1500);

  const a = `sv1 hỏi ${info.project.name} ${Date.now()}: bài 3 nộp ở đâu vậy?`;
  await sv1.page.getByLabel('Nhập tin nhắn').fill(a);
  await sv1.page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(sv2.page.getByTestId('message').filter({ hasText: a })).toHaveCount(1, { timeout: 10_000 });
  const b = `sv2 trả lời ${info.project.name} ${Date.now()}: nộp trên trang môn nhé.`;
  await sv2.page.getByLabel('Nhập tin nhắn').fill(b);
  await sv2.page.getByRole('button', { name: 'Gửi', exact: true }).click();
  await expect(sv1.page.getByTestId('message').filter({ hasText: b })).toHaveCount(1, { timeout: 10_000 });

  // gv1 chia nhóm (lần đầu) và đặt hạn nộp cho lớp INT1340-01.
  const section = (await sections(gv1.page)).find((s) => s.course.code === 'INT1340')!;
  const existing = await json<{ items: unknown[] }>(await gv1.page.request.get(`/api/sections/${section.id}/groups`));
  if (existing.items.length === 0) {
    const random = await json<{ items: { name: string; userIds: string[] }[] }>(await gv1.page.request.post(`/api/sections/${section.id}/groups/random`, { data: { size: 4 } }));
    expect(random.items.length).toBeGreaterThan(1);
    const created = await gv1.page.request.post(`/api/sections/${section.id}/groups`, { data: { groups: random.items.slice(0, 3) } });
    expect(created.ok()).toBeTruthy();
  }
  const groups = await json<{ items: unknown[] }>(await gv1.page.request.get(`/api/sections/${section.id}/groups`));
  expect(groups.items.length).toBeGreaterThanOrEqual(1);
  const title = `Nộp bài tập nhóm 1 (${info.project.name} ${Date.now()})`;
  const dueAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const dl = await gv1.page.request.post(`/api/sections/${section.id}/deadlines`, { data: { title, kind: 'SUBMISSION', dueAt } });
  expect(dl.status()).toBe(201);
  await sv1.page.goto('/calendar');
  await expect(sv1.page.getByTestId('deadline-item').filter({ hasText: title })).toBeVisible();
  await Promise.all([sv1.ctx.close(), sv2.ctx.close(), gv1.ctx.close()]);
});

test('bước 4: sv1 lưu tin của mình thành câu hỏi, rồi hỏi trợ lý AI và nhận nguồn', async ({ browser }, info) => {
  const sv1 = await openAs(browser, info, 'sv1@demo.test');
  const p = sv1.page;
  const section = (await sections(p)).find((s) => s.course.code === 'INT1340')!;
  const conv = (await conversations(p)).find((c) => c.type === 'SECTION' && c.sectionId === section.id)!;
  const text = `Mô hình thác nước khác mô hình lặp thế nào? (${info.project.name} ${Date.now()})`;
  expect((await sendApi(p, conv.id, text)).ok()).toBeTruthy();
  await p.goto(`/chat/${conv.id}`);
  const bubble = p.getByTestId('message').filter({ hasText: text });
  await bubble.getByRole('button', { name: 'Tùy chọn cho tin nhắn của bạn' }).click();
  await p.getByRole('menuitem', { name: 'Lưu thành câu hỏi' }).click();
  const notice = p.getByTestId('message-menu-notice');
  await expect(notice).toContainText('Đã lưu thành câu hỏi của môn');
  await notice.getByRole('link', { name: 'Xem câu hỏi' }).click();
  await expect(p.getByTestId('question-item').filter({ hasText: text })).toBeVisible();

  // Tài liệu "Giáo trình chương 1" đã được nạp sẵn lúc seed nên có nguồn ngay, không phải chờ hàng đợi.
  await p.goto(`/courses/${section.course.id}?tab=assistant`);
  await p.getByLabel('Câu hỏi của bạn').fill('Mô hình thác nước gồm những giai đoạn nào?');
  await p.getByRole('button', { name: 'Hỏi' }).click();
  const source = p.getByTestId('assistant-source').first();
  await expect(source).toBeVisible({ timeout: 20_000 });
  await expect(source).toContainText('Quy trình phát triển phần mềm');
  await sv1.ctx.close();
});

test('bước 5: sv2 thấy giáo trình cũ được gợi ý và nhắn người bán', async ({ browser }, info) => {
  const sv2 = await openAs(browser, info, 'sv2@demo.test');
  const p = sv2.page;
  await p.goto('/market');
  const first = p.getByTestId('suggestions').getByTestId('listing').first();
  await expect(first).toContainText('Giáo trình Nhập môn công nghệ phần mềm');
  await first.click();
  await expect(p).toHaveURL(/\/market\/[0-9a-f-]{36}$/);
  await p.getByRole('button', { name: 'Nhắn người bán' }).click();
  await expect(p).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await expect(p.getByLabel('Nhập tin nhắn')).toBeVisible();
  await sv2.ctx.close();
});

test('bước 6: sv2 báo cáo một bài xấu, mod ẩn đi', async ({ browser }, info) => {
  const sv2 = await openAs(browser, info, 'sv2@demo.test');
  const mod = await openAs(browser, info, 'mod@demo.test');
  const feedHas = async (page: Page) => {
    for (let cursor: string | null = null, n = 0; n < 10; n++) {
      const r: { items: { body: string }[]; nextCursor: string | null } = await json(await page.request.get(`/api/feed?limit=50${cursor ? `&cursor=${cursor}` : ''}`));
      if (r.items.some((x) => x.body.includes(BAD_POST))) return true;
      if (!r.nextCursor) return false;
      cursor = r.nextCursor;
    }
    return false;
  };
  // Project chạy sau: bài xấu đã bị ẩn ở lần trước, nên tạo một bài mới cùng nội dung.
  if (!(await feedHas(sv2.page))) {
    const author = await openAs(browser, info, 'sv7@demo.test');
    const res = await author.page.request.post('/api/posts', { data: { topic: 'LIFE', body: `${BAD_POST}! Nhắn Zalo để nhận việc ngay (${info.project.name}).` } });
    expect(res.ok()).toBeTruthy();
    await author.ctx.close();
  }

  await sv2.page.goto('/');
  const post = sv2.page.getByTestId('post').filter({ hasText: BAD_POST }).first();
  await scrollUntilVisible(sv2.page, post);
  await expect(post).toBeVisible();
  await post.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
  await sv2.page.getByRole('menuitem', { name: 'Báo cáo' }).click();
  const dlg = sv2.page.getByRole('dialog', { name: 'Báo cáo bài viết' });
  await dlg.getByLabel('Lý do báo cáo').fill('Quảng cáo kiếm tiền, nghi lừa đảo');
  await dlg.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect(sv2.page.getByTestId('safety-notice')).toContainText('Đã gửi báo cáo');

  await mod.page.goto('/moderation');
  const item = mod.page.getByTestId('report').filter({ hasText: BAD_POST }).first();
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Ẩn', exact: true }).click();
  await expect(mod.page.getByTestId('report').filter({ hasText: BAD_POST })).toHaveCount(0);
  expect(await feedHas(sv2.page)).toBe(false);
  await Promise.all([sv2.ctx.close(), mod.ctx.close()]);
});

test('bước 7: gv1 kết thúc môn; +14 ngày thì nhóm chỉ đọc, tài liệu vẫn ở trang môn', async ({ browser }, info) => {
  const gv1 = await openAs(browser, info, 'gv1@demo.test');
  const admin = await openAs(browser, info, 'admin@demo.test');
  const student = await openAs(browser, info, 'sv6@demo.test'); // sv6 học KTE1205-01 do gv1 dạy
  try {
    const section = (await sections(gv1.page)).find((s) => s.course.code === 'KTE1205')!;
    if (section.status === 'ACTIVE') {
      await gv1.page.goto(`/classes/${section.id}`);
      await gv1.page.getByRole('button', { name: 'Kết thúc môn', exact: true }).first().click();
      await gv1.page.getByRole('dialog', { name: 'Xác nhận kết thúc môn' }).getByRole('button', { name: 'Kết thúc môn' }).click();
      await expect(gv1.page.getByText(/Môn đã kết thúc/)).toBeVisible();
    } else {
      test.info().annotations.push({ type: 'ghi chú', description: 'Lớp KTE1205-01 đã kết thúc ở lần chạy trước; chỉ kiểm tra trạng thái sau lưu trữ.' });
    }

    // Tua đồng hồ ứng dụng +14 ngày (chỉ có khi DEMO_MODE) và chạy lưu trữ.
    const clock = await json<{ archived: number }>(await admin.page.request.post('/api/dev/clock', { data: { offsetDays: 14 } }));
    expect(clock.archived).toBeGreaterThanOrEqual(0);
    const after = (await sections(gv1.page)).find((s) => s.id === section.id)!;
    expect(after.status).toBe('ARCHIVED');

    // Nhóm chat chỉ đọc: gửi tin bị từ chối, giao diện báo "Lớp đã lưu trữ, chỉ đọc."
    const conv = (await conversations(student.page)).find((c) => c.type === 'SECTION' && c.sectionId === section.id)!;
    expect(conv.readOnly).toBe(true);
    expect((await sendApi(student.page, conv.id, 'tin sau khi lưu trữ')).status()).toBe(409);
    await student.page.goto(`/chat/${conv.id}`);
    await expect(student.page.getByTestId('readonly-note')).toHaveText('Lớp đã lưu trữ, chỉ đọc.');

    // Tài liệu của môn vẫn còn ở trang môn.
    await student.page.goto(`/courses/${section.course.id}?tab=documents`);
    await expect(student.page.getByTestId('document-item').first()).toBeVisible();
    const docs = await json<{ items: unknown[] }>(await student.page.request.get(`/api/courses/${section.course.id}/documents`));
    expect(docs.items.length).toBeGreaterThanOrEqual(1);
  } finally {
    await admin.page.request.post('/api/dev/clock', { data: { offsetDays: 0 } });
    await Promise.all([gv1.ctx.close(), admin.ctx.close(), student.ctx.close()]);
  }
});

test('PWA: manifest hợp lệ, biểu tượng tải được, trang có liên kết manifest', async ({ page, request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBeTruthy();
  const m = (await res.json()) as { name: string; theme_color: string; background_color: string; display: string; lang: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };
  expect(m).toMatchObject({ name: 'UTT Connect', theme_color: '#ffffff', background_color: '#f2f2f8', display: 'standalone', lang: 'vi' });
  expect(m.icons.some((i) => i.sizes === '192x192')).toBe(true);
  expect(m.icons.some((i) => i.sizes === '512x512')).toBe(true);
  expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const i of m.icons) expect((await request.get(i.src)).ok(), i.src).toBeTruthy();

  await page.goto('/login');
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1);
  // Thanh trình duyệt cùng màu thanh trên của giao diện đang hiện (mặc định theo máy).
  const bar = page.locator('meta[name=theme-color]');
  await expect(bar).toHaveAttribute('content', '#fff');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(bar).toHaveAttribute('content', '#1b1a28');
});
