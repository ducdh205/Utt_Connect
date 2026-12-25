import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const image = (name: string, padding = 0) => ({
  name,
  mimeType: 'image/png',
  buffer: Buffer.concat([PNG, randomBytes(padding)]),
});
const FEED = /\/api\/feed(\?|$)/;
const spoken = (page: Page) => page.locator('#announcer');
const retry = (page: Page) => page.getByRole('button', { name: 'Thử lại', exact: true });

async function addPost(page: Page, body = `Bài chờ tải ${Date.now()}`) {
  expect((await page.request.post('/api/posts', { data: { topic: 'LIFE', body } })).ok()).toBeTruthy();
  return page.getByTestId('post').filter({ hasText: body });
}

test('bảng tin tới chậm: có khung chờ và lời báo cho trình đọc màn hình, có bài thì khung chờ biến mất', async ({ page }) => {
  await loginDemo(page);
  const post = await addPost(page);
  await page.route(FEED, async (r) => {
    await new Promise((ok) => setTimeout(ok, 1500));
    await r.continue();
  });
  await page.goto('/');
  await expect(page.getByTestId('loading')).toHaveAttribute('aria-busy', 'true');
  await expect(spoken(page)).toHaveText('Đang tải bảng tin…');
  // Khung chờ đúng hình nội dung thật: chỗ ảnh đại diện phải tròn.
  const avatar = page.getByTestId('loading').locator('.h-10.w-10').first();
  expect(await avatar.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThanOrEqual(20);
  await expect(post).toBeVisible();
  await expect(page.getByTestId('loading')).toHaveCount(0);
  await expect(spoken(page)).toHaveText('');
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`khung chờ trong suốt suốt 200ms đầu, mạng nhanh không bị nháy (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await loginDemo(page);
    let release = () => {};
    const held = new Promise<void>((ok) => (release = ok));
    await page.route(FEED, async (r) => {
      await held;
      await r.continue();
    });
    await page.goto('/');
    const opacity = await page.getByTestId('loading').evaluate((el) => {
      // Cho hiệu ứng chạy lại từ đầu, để kết quả không phụ thuộc lúc đo sớm hay muộn.
      (el as HTMLElement).style.animation = 'none';
      void (el as HTMLElement).offsetWidth;
      (el as HTMLElement).style.animation = '';
      const [a] = el.getAnimations();
      return [190, 1000].map((t) => {
        if (a) a.currentTime = t;
        return getComputedStyle(el).opacity;
      });
    });
    release();
    expect(opacity).toEqual(['0', '1']);
  });
}

test('bảng tin lỗi: bấm "Thử lại" khi vẫn hỏng thì thấy đang thử rồi lỗi hiện lại; hết hỏng thì có bài', async ({ page }) => {
  await loginDemo(page);
  const post = await addPost(page);
  await page.route(FEED, (r) => r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } }));
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: 'Không tải được bài viết.' })).toBeVisible();
  await retry(page).click();
  await expect(page.getByRole('button', { name: 'Đang thử lại…' })).toBeVisible();
  await expect(page.getByText('Không tải được bài viết.')).toBeVisible();
  await expect(page.getByTestId('loading')).toHaveCount(0);
  await expect(retry(page)).toBeVisible();
  await page.unroute(FEED);
  await retry(page).click();
  await expect(post).toBeVisible();
  await expect(retry(page)).toHaveCount(0);
});

test('đang có bài mà tải lại bị đứt mạng: bài vẫn còn trên màn hình', async ({ page }) => {
  await loginDemo(page);
  const post = await addPost(page);
  await page.route('**/api/feed/new-count*', (r) => r.fulfill({ json: { count: 3 } }));
  await page.goto('/');
  await expect(post).toBeVisible();
  await page.route(FEED, (r) => r.abort());
  await page.getByTestId('new-posts').click();
  await expect(page.getByTestId('new-posts')).toHaveText('Chưa tải được, bấm để thử lại');
  await expect(post).toBeVisible();

  // Trang cá nhân tự làm mới khi quay lại thẻ trình duyệt.
  const me = (await (await page.request.get('/api/me')).json()) as { id: string };
  await page.goto(`/u/${me.id}`);
  await expect(post).toBeVisible();
  await page.route('**/api/users/*/posts*', (r) => r.abort());
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await expect(page.getByText('Không cập nhật được. Bạn đang xem nội dung đã tải trước đó.')).toBeVisible();
  await expect(post).toBeVisible();
});

test('mất mạng khi cuộn xuống tải thêm: bài đang đọc còn nguyên, có mạng bấm "Thử lại" thì tải tiếp', async ({ page, context }) => {
  await loginDemo(page);
  for (let i = 0; i < 22; i++) await addPost(page, `Bài cuộn ${Date.now()} ${i}`);
  let block = true;
  await page.route(/\/api\/feed\?.*cursor=/, (r) => (block ? r.abort() : r.continue()));
  await page.goto('/');
  const posts = page.getByTestId('post');
  await expect(posts).toHaveCount(20);
  await context.setOffline(true);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByText('Không tải thêm được bài viết.')).toBeVisible();
  await expect(posts).toHaveCount(20);
  await context.setOffline(false);
  block = false;
  await retry(page).click();
  await expect.poll(() => posts.count()).toBeGreaterThan(20);
});

test('mở thứ không còn: nói lý do và có đường quay về, không mời "Thử lại"', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/?post=khong-co');
  const focused = page.getByTestId('focused-post');
  await expect(focused.getByRole('alert')).toContainText(/Không tìm thấy|không còn/);
  await expect(retry(page)).toHaveCount(0);
  await focused.getByRole('button', { name: 'Xem bảng tin' }).click();
  await expect(focused).toHaveCount(0);

  for (const [path, back] of [
    ['/u/khong-co', 'Về bảng tin'],
    ['/market/khong-co', 'Về Chợ'],
    ['/pages/khong-co', 'Về bảng tin'],
    ['/community/khong-co', 'Về Cộng đồng'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('main').getByRole('alert')).toContainText('Không tìm thấy');
    await expect(retry(page)).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('link', { name: back })).toBeVisible();
  }
});

test('lọc chủ đề không có bài: nói đúng chủ đề đó và có nút xem mọi chủ đề', async ({ page }) => {
  await loginDemo(page);
  const post = await addPost(page);
  await page.route(/\/api\/feed\?.*topic=EVENT/, (r) => r.fulfill({ json: { items: [], nextCursor: null } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Sự kiện', exact: true }).click();
  await expect(page.getByText('Chưa có bài nào về Sự kiện')).toBeVisible();
  await page.getByRole('button', { name: 'Xem mọi chủ đề' }).click();
  await expect(post).toBeVisible();
});

test('tải ảnh lên mạng chậm: có phần trăm, trình đọc không đọc từng phần trăm; đứt mạng thì chữ và ảnh cũ còn nguyên', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await dialog.getByLabel('Nội dung').fill('Chữ đã gõ');
  const net = await page.context().newCDPSession(page);
  const speed = (uploadThroughput: number) =>
    net.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput });
  await net.send('Network.enable');
  await speed(200 * 1024);
  await page.getByTestId('post-images').setInputFiles(image('mot.png', 1024 * 1024));
  await expect(dialog.getByText(/[1-9]\d?%/)).toBeVisible();
  const live = dialog.locator('[aria-live=polite]');
  await expect(live).toContainText('Đang tải lên…');
  expect(await live.locator('*:not([aria-hidden=true] *):not([aria-hidden=true])').allInnerTexts()).toEqual(['Đang tải lên…']);
  await expect(dialog.getByRole('img', { name: 'mot.png' })).toBeVisible({ timeout: 15_000 });
  await speed(-1);

  await page.route('**/api/uploads', (r) => r.abort());
  await page.getByTestId('post-images').setInputFiles(image('hai.png'));
  await expect(dialog.getByRole('alert')).toContainText('Không kết nối được máy chủ');
  await expect(dialog.getByLabel('Nội dung')).toHaveValue('Chữ đã gõ');
  await expect(dialog.getByRole('img', { name: 'mot.png' })).toBeVisible();
  await page.unroute('**/api/uploads');
  // Máy chủ trả về thứ không đọc được: vẫn báo lỗi, không kẹt ở "Đang xử lý…".
  await page.route('**/api/uploads', (r) => r.fulfill({ status: 200, body: '<html></html>' }));
  await page.getByTestId('post-images').setInputFiles(image('ba.png'));
  await expect(dialog.getByRole('alert')).toContainText('Không tải được ảnh lên.');
  await page.unroute('**/api/uploads');
  await page.getByTestId('post-images').setInputFiles(image('hai.png'));
  await expect(dialog.getByRole('img', { name: 'hai.png' })).toBeVisible();
});

test('gửi xong 100% mà máy chủ chưa trả lời thì ghi "Đang xử lý…"', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/');
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
  // Máy chủ nhận đủ tệp rồi mới trả lời chậm: giữ câu trả lời lại ở XMLHttpRequest.
  await page.evaluate(() => {
    const add = XMLHttpRequest.prototype.addEventListener;
    const slow = (fn: EventListener) => function (this: XMLHttpRequest, e: Event) { setTimeout(() => fn.call(this, e), 1500); };
    Object.defineProperty(XMLHttpRequest.prototype, 'onload', {
      set(fn: EventListener) {
        add.call(this, 'load', slow(fn));
      },
    });
  });
  await page.getByTestId('post-images').setInputFiles(image('cham.png', 1000));
  const dialog = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await expect(dialog.locator('[aria-live=polite]')).toContainText('Đang xử lý…');
  await expect(dialog.getByRole('img', { name: 'cham.png' })).toBeVisible();
});

test('ảnh trong bài mờ dần vào khi tải xong; ảnh đã có sẵn thì hiện ngay, không kẹt trong suốt', async ({ page }) => {
  await loginDemo(page);
  const up = await page.request.post('/api/uploads', { multipart: { file: image('bai.png') } });
  const body = `Bài có ảnh ${Date.now()}`;
  const data = { topic: 'LIFE', body, imageIds: [((await up.json()) as { id: string }).id] };
  expect((await page.request.post('/api/posts', { data })).ok()).toBeTruthy();
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route('**/api/attachments/*/content', async (r) => {
    await held;
    await r.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const img = page.getByTestId('post').filter({ hasText: body }).locator('img[alt="Ảnh trong bài viết"]');
  await img.scrollIntoViewIfNeeded();
  await expect(img).toHaveCSS('opacity', '0');
  release();
  await expect(img).toHaveCSS('opacity', '1');
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Chợ' }).click();
  await expect(page).toHaveURL(/market/);
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Bảng tin' }).click();
  await expect(img).toHaveCSS('opacity', '1');
});

test('các danh sách bài của nhóm cùng hỏng thì chỉ báo một lần; bài chờ duyệt ở mục quản trị vẫn báo riêng', async ({ page }) => {
  await loginDemo(page);
  const made = await page.request.post('/api/groups', { data: { name: `Nhóm lỗi ${Date.now()}`, visibility: 'PUBLIC' } });
  const { id } = (await made.json()) as { id: string };
  const posts = `**/api/groups/${id}/posts**`;
  await page.goto(`/groups/${id}`);
  await expect(page.getByText('Chưa có bài viết mới nào.')).toBeVisible();
  await page.route(posts, (r) => r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'Máy chủ bận.' } }));
  const failed = page.waitForResponse((r) => r.url().includes('/pinned'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await failed;
  await expect(page.getByText('Không cập nhật được.')).toHaveCount(1);

  await page.reload();
  await expect(retry(page).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Không tải được bài viết.')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Quản lý' }).click();
  await expect(page.getByRole('main').getByText('Không tải được bài viết.')).toHaveCount(1);
});

test('môn không có: lý do chỉ hiện một lần; hội thoại không xem được: có đường về danh sách, không có ô nhập', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/courses/khong-co');
  await expect(page.getByRole('main').getByRole('alert').first()).toContainText('Không tìm thấy');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Về danh sách lớp' })).toHaveCount(1);
  await expect(page.getByRole('tab')).toHaveCount(0);

  await page.goto('/chat/khong-co');
  await expect(page.getByLabel('Nhập tin nhắn')).toHaveCount(0);
  await page.getByRole('link', { name: 'Về danh sách tin nhắn' }).click();
  await expect(page).toHaveURL(/\/chat$/);
});

test('địa chỉ không có: báo bằng tiếng Việt, có đường về trang chủ', async ({ page }) => {
  await loginDemo(page);
  const res = await page.goto('/khong-co-trang-nay');
  expect(res!.status()).toBe(404);
  await expect(page.getByText('Không có trang này')).toBeVisible();
  await page.getByRole('link', { name: 'Về trang chủ' }).click();
  await expect(page.getByRole('heading', { name: 'Bảng tin' })).toBeVisible();
});

const api500 = { status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } };
const review = { id: 'r1', courseId: 'c', body: 'Đọc trước chương 2.', difficulty: 3, author: { id: 'x', name: 'An' }, createdAt: '2026-12-01T00:00:00Z' };

/** Tạo sẵn một tin bán, một câu hỏi có câu trả lời, một hạn nộp; trả về các địa chỉ cần mở. */
async function studyData(page: Page) {
  const post = async (path: string, data: object) => (await (await page.request.post(`/api${path}`, { data })).json()) as { id: string };
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const course = items[0].course.id;
  const listing = await post('/market/listings', { title: `Giáo trình ${Date.now()}`, price: 50000, category: 'Giáo trình', description: '' });
  const question = await post(`/courses/${course}/questions`, { title: `Câu hỏi ${Date.now()}`, body: 'Chương 2 học gì?' });
  await post(`/questions/${question.id}/answers`, { body: 'Xem lại ví dụ 3' });
  return { course, listing: listing.id, question: question.id };
}

for (const [name, path, api, message, shown] of [
  ['lịch', '/calendar', /\/api\/deadlines$/, 'Không tải được lịch.', 'deadline-item'],
  ['Chợ', '/market', /\/api\/market\/listings\?/, 'Không tải được tin bán.', 'listing'],
  ['một tin bán', '/market/LISTING', /\/api\/market\/listings\/[^/]+$/, 'Không tải được tin này.', 'price'],
  ['môn học', '/courses/COURSE', /\/api\/courses\/[^/]+$/, 'Không tải được thông tin môn học.', 'course-code'],
  ['tài liệu', '/courses/COURSE?tab=documents', /\/documents$/, 'Không tải được danh sách tài liệu.', 'document-item'],
  ['hỏi đáp', '/courses/COURSE?tab=qa', /\/courses\/[^/]+\/questions/, 'Không tải được danh sách câu hỏi.', 'question-item'],
  ['một câu hỏi', '/courses/COURSE?tab=qa&q=QUESTION', /\/api\/questions\/[^/]+$/, 'Không tải được câu hỏi.', 'answer-item'],
  ['kinh nghiệm', '/courses/COURSE?tab=experience', /\/reviews(\?.*)?$/, 'Không tải được kinh nghiệm môn học.', 'review-item'],
] as const)
  test(`${name}: tải chậm có khung chờ, hỏng có "Thử lại" và bấm thì hiện nội dung`, async ({ page }) => {
    await loginDemo(page);
    const ids = await studyData(page);
    if (shown === 'deadline-item')
      await page.route(api, (r) =>
        r.fulfill({ json: { items: [{ id: 'd', sectionId: 's', title: 'Bài 1', kind: 'EXAM', dueAt: new Date(Date.now() + 9e8).toISOString(), courseName: 'Môn A', sectionCode: '01' }] } }),
      );
    if (shown === 'review-item') await page.route(api, (r) => r.fulfill({ json: { items: [review], nextCursor: null } }));
    let broken = true;
    await page.route(api, async (r) => {
      if (!broken) return r.fallback();
      await new Promise((ok) => setTimeout(ok, 600));
      await r.fulfill(api500);
    });
    await page.goto(path.replace('COURSE', ids.course).replace('LISTING', ids.listing).replace('QUESTION', ids.question));
    await expect(page.getByTestId('loading').first()).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert').filter({ hasText: message })).toBeVisible();
    await expect(page.getByText(/^Chưa có/)).toHaveCount(0);
    broken = false;
    await retry(page).first().click();
    await expect(page.getByTestId(shown).first()).toBeVisible();
    await expect(retry(page)).toHaveCount(0);
  });

test('tải thêm tin ở Chợ bị lỗi: tin đang xem còn nguyên, bấm "Thử lại" thì tải tiếp', async ({ page }) => {
  await loginDemo(page);
  await studyData(page);
  const [first] = ((await (await page.request.get('/api/market/listings?limit=1')).json()) as { items: { id: string; title: string }[] }).items;
  let broken = true;
  await page.route(/\/api\/market\/listings\?/, (r) => {
    if (!r.request().url().includes('cursor=')) return r.fulfill({ json: { items: [first], nextCursor: 'x' } });
    return broken ? r.fulfill(api500) : r.fulfill({ json: { items: [{ ...first, id: 'y', title: 'Tin trang hai' }], nextCursor: null } });
  });
  await page.goto('/market');
  await expect(page.getByText('Không tải thêm được tin bán.')).toBeVisible();
  await expect(page.getByTestId('listings').getByText(first.title)).toBeVisible();
  broken = false;
  await retry(page).click();
  await expect(page.getByText('Tin trang hai')).toBeVisible();
});

const T = '2026-12-01T00:00:00Z';
const list = (item: object) => ({ items: [item], nextCursor: null });
const report = (id: string, extra: object = {}) => ({
  id, createdAt: T, targetType: 'POST', targetId: 't', reason: 'Nội dung rác', status: 'OPEN', reporter: { id: 'x', name: 'An' },
  target: { summary: 'Bài bị báo cáo', authorId: 'y', authorName: 'Bình' }, resolvedAt: null, note: null, ...extra,
});
const notice = { id: 'n1', type: 'section.closing', payload: { title: 'Môn sắp đóng', body: 'Còn 14 ngày', url: '/' }, readAt: null, createdAt: T };

/** Địa chỉ, lời gọi API bị chậm rồi hỏng, câu báo lỗi, thứ hiện ra khi thử lại, và dữ liệu giả khi dữ liệu demo không chắc có. */
const LEFT: { name: string; as?: string; path: string; tab?: string; api: RegExp; message: string; shown: string; empty?: string; json?: object }[] = [
  { name: 'khám phá hội nhóm', path: '/groups', api: /\/api\/groups\?/, message: 'Không tải được danh sách nhóm.', shown: 'group-card', empty: 'Chưa có nhóm nào' },
  { name: 'nhóm của tôi', path: '/groups?tab=mine', api: /\/api\/groups\/mine$/, message: 'Không tải được nhóm của bạn.', shown: 'group-card', empty: 'Bạn chưa vào nhóm nào' },
  { name: 'Cộng đồng', path: '/community', api: /\/api\/community\/posts\?/, message: 'Không tải được bài đăng.', shown: 'community-item', empty: 'Chưa có bài nào', json: list({ id: 'b', kind: 'STUDY_BUDDY', body: 'Tìm bạn ôn thi', photos: [], author: { id: 'x', name: 'An' }, createdAt: T }) },
  { name: 'một bài Cộng đồng', path: '/community/b', api: /\/api\/community\/posts\/b$/, message: 'Không tải được bài này.', shown: 'community-post', json: { id: 'b', kind: 'STUDY_BUDDY', body: 'Tìm bạn ôn thi', photos: [], author: { id: 'x', name: 'An' }, createdAt: T } },
  { name: 'một hội nhóm', path: '/groups/GROUP', api: /\/api\/groups\/[0-9a-f-]{36}$/, message: 'Không tải được nhóm.', shown: 'cover-input' },
  { name: 'thành viên nhóm', path: '/groups/GROUP?tab=members', api: /\/members\?status=ACTIVE/, message: 'Không tải được danh sách.', shown: 'group-member' },
  { name: 'ảnh của nhóm', path: '/groups/GROUP?tab=images', api: /\/images\?/, message: 'Không tải được ảnh.', shown: 'group-images', empty: 'Chưa có ảnh nào', json: list({ id: 'i', postId: 'p', url: '/icon.svg', width: 9, height: 9 }) },
  { name: 'tìm người', path: '/people?q=nguyen', api: /\/api\/search\/people/, message: 'Không tìm được.', shown: 'person', empty: 'Không tìm thấy ai' },
  { name: 'tìm kiếm', path: '/search?q=nguyen&tab=people', api: /\/api\/search\/people/, message: 'Không tìm được.', shown: 'search-people', empty: 'Không tìm thấy' },
  { name: 'thông báo', path: '/notifications', api: /\/api\/notifications\?/, message: 'Không tải được thông báo.', shown: 'notification-item', empty: 'Chưa có thông báo nào', json: { ...list(notice), unreadCount: 1 } },
  { name: 'trang cá nhân', path: '/u/ME', api: /\/api\/users\/[^/]+$/, message: 'Không tải được hồ sơ.', shown: 'cover-input' },
  { name: 'trang chính thức', path: '/pages/p1', api: /\/api\/pages\/p1$/, message: 'Không tải được trang này.', shown: 'page-head', json: { id: 'p1', name: 'Đoàn trường', kind: 'CLUB', isAdmin: false } },
  { name: 'sự kiện của trang', path: '/pages/p1', api: /\/api\/pages\/p1\/events/, message: 'Không tải được sự kiện.', shown: 'event', empty: 'Chưa có sự kiện nào', json: list({ id: 'e', pageId: 'p1', title: 'Ngày hội', place: 'Sân A', startsAt: T, attendeeCount: 0, attending: false }) },
  { name: 'cài đặt', path: '/settings/privacy', api: /\/api\/me$/, message: 'Không tải được cài đặt.', shown: 'setting' },
  { name: 'người đã chặn', path: '/settings/blocked', api: /\/api\/blocks$/, message: 'Không tải được danh sách chặn.', shown: 'blocked-user', empty: 'Bạn chưa chặn ai', json: { items: [{ userId: 'u', name: 'Bình', createdAt: T }] } },
  { name: 'báo cáo đang chờ', as: 'mod@demo.test', path: '/moderation', api: /reports\?status=OPEN/, message: 'Không tải được hàng đợi báo cáo.', shown: 'report', empty: 'Không có báo cáo nào', json: list(report('r1')) },
  { name: 'báo cáo đã xử lý', as: 'mod@demo.test', path: '/moderation', tab: 'Đã xử lý', api: /reports\?status=RESOLVED/, message: 'Không tải được lịch sử xử lý.', shown: 'report-done', empty: 'Chưa xử lý báo cáo nào', json: list(report('r2', { status: 'RESOLVED', resolvedAt: T })) },
  { name: 'đang hạn chế', as: 'mod@demo.test', path: '/moderation', tab: 'Đang hạn chế', api: /\/restrictions$/, message: 'Không tải được danh sách hạn chế.', shown: 'restriction', empty: 'Không có ai đang bị hạn chế', json: { items: [{ id: 'h', userId: 'u', userName: 'Bình', feature: 'POST', until: T, createdAt: T }] } },
  { name: 'số liệu', as: 'admin@demo.test', path: '/admin', api: /\/admin\/stats$/, message: 'Không tải được số liệu.', shown: 'stat-sections' },
  { name: 'tài khoản chờ duyệt', as: 'admin@demo.test', path: '/admin', api: /\/pending-users$/, message: 'Không tải được danh sách chờ duyệt.', shown: 'pending-user', empty: 'Không có tài khoản nào', json: list({ id: 'u', name: 'Bình', email: 'b@demo.test', role: 'STUDENT', createdAt: T }) },
  { name: 'nhật ký', as: 'admin@demo.test', path: '/admin', api: /\/admin\/audit\?/, message: 'Không tải được nhật ký.', shown: 'audit-row', empty: 'Chưa có thao tác nào', json: list({ id: 'a', createdAt: T, actor: { id: 'x', name: 'An' }, action: 'user.approve', targetType: 'User', targetId: 'u', meta: null }) },
];

for (const c of LEFT)
  test(`${c.name}: tải chậm có khung chờ, hỏng có "Thử lại" và bấm thì hiện nội dung`, async ({ page }) => {
    await loginDemo(page, c.as);
    let path = c.path;
    if (path.includes('GROUP') || c.shown === 'group-card') {
      const made = await page.request.post('/api/groups', { data: { name: `Nhóm chờ tải ${Date.now()}`, visibility: 'PUBLIC' } });
      path = path.replace('GROUP', ((await made.json()) as { id: string }).id);
    }
    if (path.includes('ME')) path = path.replace('ME', ((await (await page.request.get('/api/me')).json()) as { id: string }).id);
    // Trang chính thức giả: hai lời gọi còn lại trả rỗng.
    await page.route(/\/api\/pages\/p1/, (r) =>
      r.fulfill({ json: r.request().url().endsWith('p1') ? { id: 'p1', name: 'Đoàn trường', kind: 'CLUB', isAdmin: false } : { items: [], nextCursor: null } }),
    );
    let broken = true;
    await page.route(c.api, async (r) => {
      if (!broken) return c.json ? r.fulfill({ json: c.json }) : r.fallback();
      await new Promise((ok) => setTimeout(ok, 600));
      await r.fulfill(api500);
    });
    await page.goto(path);
    if (c.tab) await page.getByRole('tab', { name: c.tab }).click();
    const main = page.getByRole('main');
    await expect(main.getByTestId('loading').first()).toBeVisible();
    await expect(main.getByRole('alert').filter({ hasText: c.message })).toBeVisible();
    if (c.empty) await expect(main.getByText(c.empty)).toHaveCount(0);
    broken = false;
    await retry(page).first().click();
    await expect(main.getByTestId(c.shown).first()).toBeAttached();
    await expect(retry(page)).toHaveCount(0);
    await expect(main.getByTestId('loading')).toHaveCount(0);
  });

test('không có quyền: nói rõ và có đường về, không khung chờ mãi, không "Thử lại"', async ({ page }) => {
  await loginDemo(page);
  const main = page.getByRole('main');
  const denied = async (path: string, text: string) => {
    await page.goto(path);
    await expect(main.getByRole('alert')).toHaveText(text);
    await page.waitForLoadState('networkidle');
    await expect(main.getByTestId('loading')).toHaveCount(0);
    await expect(retry(page)).toHaveCount(0);
  };
  await denied('/moderation', 'Chỉ điều hành viên hoặc quản trị viên mới được vào trang này.');
  await denied('/admin', 'Chỉ quản trị viên mới được vào trang này.');
  await main.getByRole('link', { name: 'Về bảng tin' }).click();
  await expect(page).toHaveURL(/\/$/);
  await loginDemo(page, 'mod@demo.test');
  await denied('/admin', 'Chỉ quản trị viên mới được vào trang này.');
  // Vừa bị rút quyền khi trang vẫn tưởng mình là điều hành viên.
  await page.route('**/api/moderation/**', (r) => r.fulfill({ status: 403, json: { code: 'FORBIDDEN', message: 'Bạn không có quyền.' } }));
  await denied('/moderation', 'Bạn không có quyền.');
});

test('chưa biết mình là ai vì mạng hỏng: trang Kiểm duyệt, Quản trị mời "Thử lại", không nói nhầm là không có quyền', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  for (const [path, heading] of [['/moderation', 'tab'], ['/admin', 'region']] as const) {
    await page.route('**/api/me', (r) => r.fulfill(api500));
    await page.goto(path);
    await expect(retry(page)).toBeVisible();
    await expect(page.getByText(/^Chỉ /)).toHaveCount(0);
    await page.unroute('**/api/me');
    await retry(page).click();
    await expect(page.getByRole('main').getByRole(heading).first()).toBeVisible();
  }
});

test('tìm kiếm hỏng một loại: loại khác vẫn hiện; hỏng hết thì không nói là "không tìm thấy"', async ({ page }) => {
  await loginDemo(page);
  const messages = '**/api/search/messages?*';
  await page.route(messages, (r) => r.fulfill(api500));
  await page.goto('/search?q=nguyen');
  await expect(page.getByTestId('search-people')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Không tìm được tin nhắn.' })).toBeVisible();
  await expect(retry(page)).toHaveCount(1);
  await page.unroute(messages);
  await retry(page).click();
  await expect(retry(page)).toHaveCount(0);

  await page.route(/\/api\/(search\/|groups\?|market\/)/, (r) => r.fulfill(api500));
  await page.goto('/search?q=nguyen');
  await expect(retry(page)).toHaveCount(1);
  await expect(page.getByText(/^Không tìm thấy/)).toHaveCount(0);
});

test('đang có danh sách mà làm mới hỏng: hội nhóm, người đã chặn vẫn còn trên màn hình', async ({ page }) => {
  await loginDemo(page);
  await page.request.post('/api/groups', { data: { name: `Nhóm giữ lại ${Date.now()}`, visibility: 'PUBLIC' } });
  await page.route('**/api/blocks', (r) => r.fulfill({ json: { items: [{ userId: 'u', name: 'Bình', createdAt: T }] } }));
  for (const [path, api, shown] of [
    ['/groups', /\/api\/groups\?/, 'group-card'],
    ['/groups?tab=mine', /\/api\/groups\/mine/, 'group-card'],
    ['/settings/blocked', /\/api\/blocks$/, 'blocked-user'],
  ] as const) {
    await page.goto(path);
    const item = page.getByTestId(shown).first();
    await expect(item).toBeVisible();
    await page.route(api, (r) => r.fulfill(api500));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    await expect(page.getByText('Không cập nhật được. Bạn đang xem nội dung đã tải trước đó.')).toBeVisible();
    await expect(item).toBeVisible();
  }
});
