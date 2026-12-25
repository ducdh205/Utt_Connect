import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const WIDTHS = [320, 375, 768, 1024, 1280, 1920];
/** Tên người, lớp, môn, nhóm, trang và hội thoại trong mọi câu trả lời của máy chủ. */
const NAMES = /"(name|title|courseName)":"(?:[^"\\]|\\.)*"/g;
const LONG = 'Nguyễnthịhoàngphươnguyên'.repeat(5).slice(0, 100);

const GV = 'gv1@demo.test';
/** Địa chỉ có chữ HOA thì thay bằng id thật. */
const PAGES: { path: string; as?: string }[] = [
  { path: '/', as: '' },
  { path: '/login', as: '' },
  { path: '/pending' },
  { path: '/' },
  { path: '/chat' },
  { path: '/chat/CONVERSATION' },
  { path: '/classes' },
  ...['announcements', 'deadlines', 'chat', 'documents', 'members', 'groups'].map((t) => ({ path: `/classes/SECTION?tab=${t}`, as: GV })),
  ...['documents', 'qa', 'experience', 'assistant'].map((t) => ({ path: `/courses/COURSE?tab=${t}` })),
  { path: '/calendar' },
  { path: '/market' },
  { path: '/market/LISTING' },
  { path: '/groups' },
  ...['posts', 'members', 'images', 'manage'].map((t) => ({ path: `/groups/GROUP?tab=${t}` })),
  { path: '/pages/PAGE' },
  { path: '/people?q=nguyen' },
  { path: '/search?q=nguyen' },
  { path: '/u/ME' },
  { path: '/notifications' },
  { path: '/settings' },
  ...['account', 'privacy', 'notifications', 'appearance', 'blocked'].map((s) => ({ path: `/settings/${s}` })),
  { path: '/menu' },
  { path: '/moderation', as: 'mod@demo.test' },
  { path: '/admin', as: 'admin@demo.test' },
  { path: '/community' },
  { path: '/community?view=mine' },
  { path: '/community/COMMUNITY' },
];

const ids: Record<string, string> = {};
test.beforeAll(async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  const get = async <T>(path: string) => (await (await page.request.get(`/api${path}`)).json()) as T;
  const post = async (path: string, data: object) => ((await (await page.request.post(`/api${path}`, { data })).json()) as { id: string }).id;
  type List<T> = { items: (T & { id: string })[] };
  await loginDemo(page, GV);
  ids.SECTION = (await get<List<object>>('/sections')).items[0].id;
  await loginDemo(page);
  ids.ME = (await get<{ id: string }>('/me')).id;
  ids.COURSE = (await get<List<{ course: { id: string } }>>('/sections')).items[0].course.id;
  ids.CONVERSATION = (await get<List<{ type: string }>>('/conversations?limit=100')).items.find((c) => c.type === 'SECTION')!.id;
  ids.PAGE = (await get<List<object>>('/pages')).items[0].id;
  ids.LISTING = await post('/market/listings', { title: 'Giáo trình thử cỡ màn hình', price: 50_000, category: 'Giáo trình', description: 'Còn mới' });
  ids.GROUP = await post('/groups', { name: `Nhóm thử cỡ màn hình ${Date.now()}`, visibility: 'PUBLIC' });
  await post(`/groups/${ids.GROUP}/posts`, { topic: 'STUDY', body: 'Bài trong nhóm' });
  ids.COMMUNITY = await post('/community/posts', { kind: 'ROOM', side: 'OFFER', title: 'Phòng thử cỡ màn hình', body: 'Còn trống', price: 2_500_000, place: 'Thanh Xuân' });
  const mine = await post('/posts', { topic: 'LIFE', body: 'Bài của mình ở trang cá nhân' });
  await loginDemo(page, 'sv2@demo.test');
  await post('/reports', { targetType: 'POST', targetId: mine, reason: 'Báo cáo thử cỡ màn hình' });
  await ctx.close();
});

/** Không cuộn ngang được; có tràn thì nêu phần tử thò ra. */
async function expectFits(page: Page, what: string) {
  const { over, by } = await page.evaluate(() => {
    const root = document.documentElement;
    const wide = [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > root.clientWidth + 1);
    return {
      over: root.scrollWidth - root.clientWidth,
      by: wide.slice(-3).map((el) => `${el.tagName} ${el.textContent!.slice(0, 30)}`).join(' | '),
    };
  });
  expect.soft(over, `${what}: ${over > 0 ? by : ''}`).toBeLessThanOrEqual(0);
}

async function openPage(page: Page, path: string, as: string | undefined) {
  if (as !== '') await loginDemo(page, as);
  if (path === '/pending') await page.route('**/api/me', (r) => r.fulfill({ json: { status: 'PENDING' } }));
  await page.goto(path.replace(/[A-Z]{2,}/, (key) => ids[key]));
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('loading')).toHaveCount(0);
}

test.use({ isMobile: false, hasTouch: false });

for (const { path, as } of PAGES) {
  const name = as === '' ? `${path} (chưa đăng nhập)` : path;
  test(`${name}: không tràn ngang từ 320 tới 1920px, cả khi chữ phóng to 200%`, async ({ page }) => {
    await openPage(page, path, as);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);
      await expectFits(page, `${width}px`);
    }
    await page.setViewportSize({ width: 375, height: 800 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await page.waitForTimeout(100);
    await expectFits(page, 'chữ 200%');
  });

  if (as === '') continue;
  test(`${name}: tên người, lớp, nhóm dài 100 ký tự không dấu cách thì không tràn ngang`, async ({ page }) => {
    await page.route('**/api/**', async (r) => {
      const res = await r.fetch();
      if (!res.headers()['content-type']?.includes('json')) return r.fulfill({ response: res });
      await r.fulfill({ response: res, body: (await res.text()).replace(NAMES, `"$1":"${LONG}"`) });
    });
    await openPage(page, path, as);
    if (path !== '/pending') await expect(page.getByText(LONG).first(), 'tên dài có hiện trên trang').toBeAttached();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);
      await expectFits(page, `${width}px`);
    }
  });
}
