import { expect, test, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

const ROOM = { kind: 'ROOM', side: 'OFFER', place: 'Cầu Giấy', price: 2_500_000, body: 'Phòng khép kín.' };

/** Bài tạo qua API trong lúc thử; thử xong thì xóa. */
let made: string[] = [];
async function addPost(page: Page, data: object): Promise<string> {
  const res = await page.request.post('/api/community/posts', { data });
  expect(res.status(), await res.text()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  made.push(id);
  return id;
}

test.afterEach(async ({ page }) => {
  for (const id of made) await page.request.delete(`/api/community/posts/${id}`);
  made = [];
});

const cards = (page: Page) => page.getByTestId('community-item');
const card = (page: Page, text: string) => cards(page).filter({ hasText: text });
const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Chuyên mục cộng đồng' }).getByRole('tab', { name, exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: /^Tìm trong mục/ });

/** Điện thoại: bộ lọc gập lại sau nút "Lọc". Máy tính: luôn hiện. */
async function openFilters(page: Page) {
  const button = page.getByRole('button', { name: /^Lọc/ });
  if (await button.isVisible()) await button.click();
}

for (const width of [375, 1280])
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('tìm không cần gõ dấu; lọc theo bên đăng và khoảng giá', async ({ page }) => {
      await loginDemo(page);
      const n = Date.now();
      await addPost(page, { ...ROOM, title: `Phòng một ${n}`, place: 'Đống Đa' });
      await addPost(page, { ...ROOM, title: `Phòng hai ${n}`, price: 3_500_000 });
      await addPost(page, { ...ROOM, title: `Phòng ba ${n}`, side: 'SEEK' });
      await page.goto('/community?kind=ROOM');
      await expect(card(page, `Phòng một ${n}`)).toContainText('Cho thuê');
      await expect(card(page, `Phòng một ${n}`)).toContainText('2.500.000');
      await expect(card(page, `Phòng một ${n}`)).toContainText('Đống Đa');

      await search(page).fill('dong da');
      await expect(card(page, `Phòng hai ${n}`)).toHaveCount(0);
      await expect(card(page, `Phòng một ${n}`)).toBeVisible();
      await search(page).fill(String(n));
      await expect(cards(page)).toHaveCount(3);

      await openFilters(page);
      await page.getByLabel('Bên đăng').selectOption('Cho thuê');
      await expect(cards(page)).toHaveCount(2);
      await page.getByLabel('Giá từ').fill('2tr');
      await page.getByLabel('Giá đến').fill('3tr');
      await expect(page.getByText('= 3.000.000')).toBeVisible();
      await expect(cards(page)).toHaveCount(1);
      await expect(card(page, `Phòng một ${n}`)).toBeVisible();
      await expect(page).toHaveURL(`/community?kind=ROOM&q=${n}&side=OFFER&from=2000000&to=3000000`);

      // Sai thì báo ngay ở ô, danh sách đang xem giữ nguyên.
      await page.getByLabel('Giá từ').fill('4tr');
      await expect(page.getByLabel('Giá từ')).toHaveAccessibleDescription(/lớn hơn/);
      await expect(page.getByLabel('Giá từ')).toHaveAttribute('aria-invalid', 'true');
      await expect(cards(page)).toHaveCount(1);
      await page.getByLabel('Giá từ').fill('rẻ');
      await expect(page.getByLabel('Giá từ')).toHaveAccessibleDescription(/Chưa hiểu/);
      await expect(cards(page)).toHaveCount(1);

      // Không có gì khớp thì có đường về danh sách đầy đủ.
      await page.getByLabel('Giá từ').fill('2.900.000');
      await expect(page.getByText('Không có bài nào khớp')).toBeVisible();
      await page.getByRole('button', { name: 'Xóa bộ lọc' }).last().click();
      await expect(page).toHaveURL('/community?kind=ROOM');
      await expect(search(page)).toHaveValue('');
      await expect(page.getByLabel('Giá từ')).toHaveValue('');
      await expect(card(page, `Phòng hai ${n}`)).toBeVisible();
    });

    test('mở một bài ở trang sau của danh sách rồi quay lại: đúng mục, đúng bộ lọc, đúng chỗ đang xem', async ({
      page,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      for (let i = 0; i < 26; i++) await addPost(page, { ...ROOM, title: `Phòng cuộn ${n} số ${i}.` });
      const url = `/community?kind=ROOM&q=${n}&side=OFFER`;
      await page.goto(url);
      await expect(cards(page)).toHaveCount(20);
      await cards(page).last().scrollIntoViewIfNeeded();
      await expect(cards(page)).toHaveCount(26);
      const opened = card(page, `Phòng cuộn ${n} số 2.`);
      await opened.scrollIntoViewIfNeeded();
      await opened.click();
      await expect(page).toHaveURL(/\/community\/[0-9a-f-]{36}$/);
      await expect(page.getByRole('heading', { level: 1, name: `Phòng cuộn ${n} số 2.` })).toBeVisible();
      await expect(page.getByRole('main')).toContainText('Khu vực: Cầu Giấy');
      await expect(page.getByRole('main')).toContainText(ROOM.body);

      await page.goBack();
      await expect(page).toHaveURL(url);
      await expect(tab(page, 'Phòng trọ')).toHaveAttribute('aria-selected', 'true');
      await expect(search(page)).toHaveValue(String(n));
      await expect(opened).toBeInViewport();
      await page.waitForLoadState('networkidle');
      await expect(opened).toBeInViewport();
    });

    test('gõ tìm không tạo thêm bước quay lại; đổi mục thì xóa chữ tìm, quay lại thì chữ tìm hiện lại', async ({
      page,
    }) => {
      await loginDemo(page);
      await page.goto('/menu');
      await page.getByRole('main').getByRole('link', { name: 'Cộng đồng' }).click();
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      for (const word of ['tìm', ' bạn', ' ôn', ' thi']) {
        await search(page).pressSequentially(word);
        await expect(page).toHaveURL(new RegExp(`q=[^&]*${encodeURIComponent(word.trim())}$`));
      }
      await tab(page, 'Gia sư').click();
      await expect(page).toHaveURL('/community?kind=TUTOR');
      await expect(search(page)).toHaveValue('');
      await page.goBack();
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      await expect(search(page)).toHaveValue('tìm bạn ôn thi');
      await page.goBack();
      await expect(page).toHaveURL('/menu');
    });

    test('đổi mục ngay khi vừa gõ: chữ vừa gõ không chạy sang mục mới', async ({ page }) => {
      await loginDemo(page);
      await page.goto('/community');
      await search(page).fill('chữ của mục cũ');
      await tab(page, 'Gia sư').click();
      await page.waitForTimeout(600);
      await expect(page).toHaveURL('/community?kind=TUTOR');
      await expect(search(page)).toHaveValue('');
    });

    test('vừa gõ xong đã bấm một bài khi mạng chậm: bài vẫn mở', async ({ page }) => {
      await loginDemo(page);
      const body = `Bấm nhanh ${Date.now()}`;
      const id = await addPost(page, { kind: 'STUDY_BUDDY', body });
      await page.goto('/community');
      await page.waitForLoadState('networkidle');
      await page.route(/\/community\/[0-9a-f-]{36}\?/, async (r) => {
        await new Promise((ok) => setTimeout(ok, 1000));
        await r.continue();
      });
      await search(page).fill('nhanh');
      await card(page, body).click();
      await expect(page).toHaveURL(`/community/${id}`);
      await expect(page.getByRole('main')).toContainText(body);
    });

    test('link có bộ lọc hỏng: bỏ phần hỏng, vẫn hiện danh sách', async ({ page }) => {
      await loginDemo(page);
      const n = Date.now();
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Tìm bạn học ${n}` });
      await addPost(page, { ...ROOM, title: `Phòng ${n}` });
      await page.goto('/community?kind=ABC&from=abc&side=XYZ');
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      await expect(card(page, `Tìm bạn học ${n}`)).toBeVisible();
      for (const broken of [
        'from=-5',
        'from=1.5',
        'from=99999999999',
        'from=3000000&to=2000000',
        'side=XYZ',
        'course=x',
        `q=${n}&q=x`,
      ]) {
        await page.goto(`/community?kind=ROOM&${broken}`);
        await expect(card(page, `Phòng ${n}`), broken).toBeVisible();
        await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
      }
    });

    test('phím mũi tên chuyển tab, tab đang mở nằm trọn trong màn hình', async ({ page }) => {
      await loginDemo(page);
      await page.goto('/community?kind=JOB');
      await expect(tab(page, 'Việc làm')).toHaveAttribute('aria-selected', 'true');
      await expect(tab(page, 'Việc làm')).toBeInViewport({ ratio: 1 });
      await tab(page, 'Việc làm').press('ArrowRight');
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      await expect(tab(page, 'Bạn học')).toBeFocused();
      await page.keyboard.press('End');
      await expect(tab(page, 'Việc làm')).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tabpanel')).toHaveAccessibleName('Việc làm');
    });

    test('Bạn học: lọc theo môn đang có bài; tìm không ra thì gợi ý lọc theo môn', async ({ page }) => {
      await loginDemo(page);
      const n = Date.now();
      const { items } = (await (await page.request.get('/api/courses?q=')).json()) as {
        items: { id: string; code: string; name: string }[];
      };
      const [course] = items;
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Có môn ${n}`, courseId: course.id });
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Không môn ${n}` });
      await page.goto('/community');
      await expect(card(page, `Có môn ${n}`)).toContainText(course.name);
      await search(page).fill('khongcochunaynhuthe');
      await expect(page.getByText('Không có bài nào khớp')).toBeVisible();
      await expect(page.getByText(/lọc theo môn/)).toBeVisible();
      await search(page).fill('');
      await openFilters(page);
      await page.getByLabel('Môn học').selectOption(course.id);
      await expect(card(page, `Không môn ${n}`)).toHaveCount(0);
      await expect(card(page, `Có môn ${n}`)).toBeVisible();
      await expect(page).toHaveURL(`/community?kind=STUDY_BUDDY&course=${course.id}`);
    });

    test('Đã lưu và Bài của tôi gom bài mọi mục, kể cả bài đã xong', async ({ page, browser, baseURL }) => {
      await loginDemo(page);
      const n = Date.now();
      const room = await addPost(page, { ...ROOM, title: `Phòng của tôi ${n}` });
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Bạn học của tôi ${n}` });
      expect((await page.request.post(`/api/community/posts/${room}/done`)).ok()).toBeTruthy();
      await page.goto('/community');
      await page.getByRole('link', { name: 'Bài của tôi' }).click();
      await expect(page).toHaveURL('/community?view=mine');
      await expect(page.getByRole('heading', { level: 1, name: 'Bài của tôi' })).toBeVisible();
      await expect(card(page, `Phòng của tôi ${n}`)).toContainText('Phòng trọ');
      await expect(card(page, `Phòng của tôi ${n}`)).toContainText('Đã xong');
      await expect(card(page, `Bạn học của tôi ${n}`)).toContainText('Bạn học');
      await expect(card(page, `Bạn học của tôi ${n}`)).not.toContainText('Đã xong');
      await page.goBack();
      await expect(tab(page, 'Bạn học')).toBeVisible();

      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 800 } });
      const other = await ctx.newPage();
      await loginDemo(other, 'sv2@demo.test');
      expect((await other.request.post(`/api/community/posts/${room}/save`)).ok()).toBeTruthy();
      await other.goto('/community');
      await other.getByRole('link', { name: 'Đã lưu' }).click();
      await expect(other).toHaveURL('/community?view=saved');
      await expect(card(other, `Phòng của tôi ${n}`)).toBeVisible();
      await other.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(other).toHaveURL('/community');
      await ctx.close();
    });

    test('bài cũ thiếu ô: không có chữ "null", không nhãn trống; bài tuyển người không ghi lương là "Lương thỏa thuận"', async ({
      page,
    }) => {
      await loginDemo(page);
      const old = {
        id: 'x',
        kind: 'JOB',
        side: null,
        title: 'Bài cũ',
        body: 'Nội dung',
        course: null,
        price: null,
        payUnit: null,
        place: null,
        happenedOn: null,
        photos: [],
        author: { id: 'a', name: 'An' },
        createdAt: '2026-01-05T00:00:00Z',
        editedAt: null,
        doneAt: null,
        mine: false,
        saved: false,
        canRemove: false,
      };
      const items = [
        old,
        { ...old, id: 'y', title: 'Tuyển phục vụ', side: 'OFFER' },
        { ...old, id: 'z', title: 'Tuyển gia sư nhóm', side: 'OFFER', price: 30000, payUnit: 'HOUR' },
      ];
      await page.route(/\/api\/community\/posts\?/, (r) => r.fulfill({ json: { items, nextCursor: null } }));
      await page.goto('/community?kind=JOB');
      await expect(cards(page)).toHaveCount(3);
      expect((await cards(page).nth(0).innerText()).split('\n').filter((s) => s.trim())).toEqual([
        'Bài cũ',
        'An · 05/01/2026',
      ]);
      await expect(cards(page).nth(1)).toContainText('Lương thỏa thuận');
      await expect(cards(page).nth(2)).toContainText(/30\.000\s₫ mỗi giờ/);
    });

    test('đăng bài Bạn học và Gia sư từ nút Đăng bài', async ({ page }) => {
      await loginDemo(page);
      for (const [url, kind] of [
        ['/community', 'Bạn học'],
        ['/community?kind=TUTOR', 'Gia sư'],
      ]) {
        const body = `Đăng thử ${kind} ${Date.now()}`;
        await page.goto(url);
        await page.getByRole('button', { name: `Đăng bài: ${kind}` }).click();
        const dialog = page.getByRole('dialog', { name: `Đăng bài: ${kind}` });
        await dialog.getByLabel('Nội dung').fill(body);
        if (kind === 'Gia sư') await dialog.getByLabel('Bên đăng').selectOption('Nhận dạy');
        const created = page.waitForResponse(
          (r) => r.request().method() === 'POST' && r.url().endsWith('/community/posts'),
        );
        await dialog.getByRole('button', { name: 'Đăng bài', exact: true }).click();
        made.push(((await (await created).json()) as { id: string }).id);
        await expect(card(page, body)).toBeVisible();
      }
    });
  });

test('375×667: thấy trọn bài đầu tiên của Phòng trọ mà không cuộn; vùng bấm đủ 44px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await loginDemo(page);
  await addPost(page, { ...ROOM, title: `Phòng đầu ${Date.now()}` });
  await page.goto('/community?kind=ROOM');
  await expect(cards(page).first()).toBeVisible();
  const box = (await cards(page).first().boundingBox())!;
  const nav = (await page.getByTestId('bottom-nav').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(nav.y);
  await openFilters(page);
  const small = await page
    .getByRole('main')
    .locator('a, button, select, label:has(input)')
    .evaluateAll((els) =>
      els
        .filter((e) => e.checkVisibility())
        .map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height)] as const)
        .filter(([, h]) => h < 44),
    );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('Chợ hiểu giá gõ "2tr5"', async ({ page }) => {
  await loginDemo(page);
  await page.goto('/market');
  await page.getByRole('button', { name: 'Đăng tin bán' }).click();
  await page.getByLabel('Giá (đồng)').fill('2tr5');
  await expect(page.getByTestId('price-preview')).toHaveText(/2\.500\.000\s₫/);
});

test('nhật ký quản trị gọi tên việc ẩn, bỏ ẩn, gỡ bài Cộng đồng', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  const items = ['hide', 'unhide', 'remove'].map((verb) => ({
    id: verb,
    createdAt: '2026-12-01T00:00:00Z',
    actor: { id: 'x', name: 'An' },
    action: `community_post.${verb}`,
    targetType: 'CommunityPost',
    targetId: 't',
    meta: null,
  }));
  await page.route(/\/admin\/audit\?/, (r) => r.fulfill({ json: { items, nextCursor: null } }));
  await page.goto('/admin');
  for (const label of ['Ẩn bài Cộng đồng', 'Bỏ ẩn bài Cộng đồng', 'Gỡ bài Cộng đồng'])
    await expect(page.getByTestId('audit-row').getByText(label, { exact: true })).toBeVisible();
});

test('hồ sơ người khác có điểm uy tín', async ({ page, browser, baseURL }) => {
  await loginDemo(page, 'sv2@demo.test');
  const { id } = (await (await page.request.get('/api/me')).json()) as { id: string };
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 800 } });
  const other = await ctx.newPage();
  await loginDemo(other);
  await other.goto(`/u/${id}`);
  await expect(other.getByTestId('badges')).toContainText(/Điểm uy tín: \d/);
  await ctx.close();
});
