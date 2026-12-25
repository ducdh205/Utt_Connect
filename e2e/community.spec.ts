import { randomBytes } from 'node:crypto';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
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

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const image = (name: string, padding = 0) => ({
  name,
  mimeType: 'image/png',
  buffer: Buffer.concat([PNG, randomBytes(padding)]),
});
async function upload(page: Page, name: string): Promise<string> {
  const res = await page.request.post('/api/uploads', { multipart: { file: image(name) } });
  return ((await res.json()) as { id: string }).id;
}

/** Mở trang bằng tài khoản thứ hai, trong ngữ cảnh riêng. */
async function openAs(browser: Browser, page: Page, email: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: page.viewportSize() });
  const other = await ctx.newPage();
  await loginDemo(other, email);
  return other;
}

const postButton = (page: Page) => page.getByRole('button', { name: /^Đăng bài: / });
const composer = (page: Page) => page.getByRole('dialog', { name: /^(Đăng bài: |Sửa bài)/ });
/** Bấm nút gửi của form, chờ máy chủ nhận bài mới. */
async function submitNew(page: Page): Promise<string> {
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/community/posts'));
  await composer(page).getByRole('button', { name: 'Đăng bài', exact: true }).click();
  const { id } = (await (await created).json()) as { id: string };
  made.push(id);
  return id;
}
const main = (page: Page) => page.getByRole('main');
const openMenu = (page: Page) => page.getByRole('button', { name: 'Tùy chọn cho bài đăng' }).click();
/** Mã các ảnh đang hiện, theo thứ tự. */
const photoIds = (page: Page) =>
  main(page)
    .locator('img[src*="/attachments/"]')
    .evaluateAll((els) => els.map((e) => /attachments\/([^/]+)/.exec((e as HTMLImageElement).src)![1]));

const cards = (page: Page) => page.getByTestId('community-item');
const card = (page: Page, text: string) => cards(page).filter({ hasText: text });
const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Chuyên mục cộng đồng' }).getByRole('tab', { name, exact: true });
const search = (page: Page) => page.getByRole('searchbox', { name: /^Tìm trong mục/ });

/** Điện thoại: bộ lọc gập lại sau nút "Lọc". Máy tính: luôn hiện. */
async function openFilters(page: Page) {
  await expect(search(page)).toBeVisible();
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
      await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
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
      await expect(page.getByText('Muốn tìm theo môn học thì chọn môn trong bộ lọc.')).toBeVisible();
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

    test('Ctrl+bấm một bài ngay khi vừa gõ: mở tab mới, trang này vẫn tìm theo chữ vừa gõ', async ({
      page,
      context,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Bài mở tab mới ${n}` });
      await addPost(page, { kind: 'STUDY_BUDDY', body: `Bài khác ${n}` });
      await page.goto('/community');
      await expect(card(page, `Bài khác ${n}`)).toBeVisible();
      await search(page).fill(`tab ${n}`);
      const opened = context.waitForEvent('page');
      await card(page, `Bài mở tab mới ${n}`).click({ modifiers: ['ControlOrMeta'] });
      await (await opened).close();
      await expect(page).toHaveURL(`/community?kind=STUDY_BUDDY&q=tab+${n}`);
      await expect(cards(page)).toHaveCount(1);
    });

    if (width === 1280)
      test('vừa gõ xong bấm "Cộng đồng" ở menu, vẫn ở mục đó: chữ vừa gõ vẫn được tìm', async ({ page }) => {
        await loginDemo(page);
        await page.goto('/community?kind=STUDY_BUDDY');
        await page.waitForLoadState('networkidle');
        await search(page).fill('ở lại');
        await page.getByRole('link', { name: 'Cộng đồng', exact: true }).click();
        await expect(page).toHaveURL(/q=/);
        await expect(search(page)).toHaveValue('ở lại');
      });

    test('"Về Cộng đồng": từ danh sách thì về đúng bộ lọc, mở thẳng bằng link thì về mục của bài', async ({ page }) => {
      await loginDemo(page);
      const n = Date.now();
      const id = await addPost(page, { ...ROOM, title: `Phòng để về ${n}` });
      const url = `/community?kind=ROOM&q=${n}&side=OFFER`;
      await page.goto(url);
      await card(page, String(n)).click();
      await page.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(page).toHaveURL(url);
      await expect(card(page, String(n))).toBeVisible();
      await page.goto('/community?view=mine');
      await card(page, String(n)).click();
      await page.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(page).toHaveURL('/community?view=mine');
      await page.goto(`/community/${id}`);
      await page.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(page).toHaveURL('/community?kind=ROOM');
    });

    test('Bạn học: mở form, gõ nội dung, bấm Đăng bài là xong; đang lọc thì bỏ lọc để thấy bài', async ({ page }) => {
      await loginDemo(page);
      const body = `Đăng nhanh ${Date.now()}`;
      await page.goto('/community?q=khongcobainaonhuthe');
      await expect(page.getByText('Không có bài nào khớp')).toBeVisible();
      await postButton(page).click();
      // Con trỏ đã ở ô Nội dung: gõ được ngay.
      await expect(composer(page).getByLabel('Nội dung')).toBeFocused();
      await page.keyboard.type(body);
      await expect(composer(page)).toContainText(
        'Ai xem bài cũng nhắn được cho bạn, kể cả khi bạn đang tắt nhận tin nhắn.',
      );
      // Form ngắn không bị kéo giãn cho đầy màn hình: ô sau nằm sát ô trước.
      const top = async (label: string) => (await composer(page).getByText(label, { exact: true }).boundingBox())!.y;
      const body0 = (await composer(page).getByLabel('Nội dung').boundingBox())!;
      expect((await top('Môn học (tùy chọn)')) - body0.y - body0.height).toBeLessThan(44);
      await submitNew(page);
      await expect(composer(page)).toHaveCount(0);
      await expect(page).toHaveURL('/community?kind=STUDY_BUDDY');
      await expect(card(page, body)).toBeVisible();
    });

    test('Gia sư: tìm được mọi môn của trường; chữ môn gõ dở mà chưa chọn thì nhắc, không âm thầm bỏ', async ({
      page,
    }) => {
      await loginDemo(page);
      const body = `Nhận dạy kèm ${Date.now()}`;
      const { items } = (await (await page.request.get('/api/courses?q=')).json()) as {
        items: { code: string; name: string }[];
      };
      const course = items[items.length - 1];
      await page.goto('/community?kind=TUTOR');
      await postButton(page).click();
      const form = composer(page);
      await form.getByRole('radio', { name: 'Nhận dạy' }).check();
      await form.getByLabel('Nội dung').fill(body);
      await form.getByLabel('Môn học').fill('khongcomonnay');
      await expect(form.getByText('Không có môn nào khớp.')).toBeVisible();
      await form.getByLabel('Môn học').press('Enter');
      await expect(form.getByLabel('Môn học')).not.toHaveAttribute('aria-invalid', 'true');
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      await expect(form.getByLabel('Môn học')).toHaveAccessibleDescription(/Hãy chọn một môn/);
      await form.getByLabel('Môn học').fill(course.code.toLowerCase());
      await form.getByRole('button', { name: `${course.code} - ${course.name}` }).click();
      await submitNew(page);
      await expect(card(page, body)).toContainText(course.name);
      await expect(card(page, body)).toContainText('Nhận dạy');
    });

    test('Phòng trọ: báo thiếu ở đúng ô, hiểu "2tr5", hỏi lại giá quá thấp, đăng kèm 2 ảnh', async ({ page }) => {
      await loginDemo(page);
      const title = `Phòng đăng thử ${Date.now()}`;
      await page.goto('/community?kind=ROOM');
      await postButton(page).click();
      const form = composer(page);
      let sent = 0;
      page.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith('/community/posts') && sent++));
      const submit = form.getByRole('button', { name: 'Đăng bài', exact: true });
      await submit.click();
      await expect(form.getByRole('radiogroup', { name: 'Bên đăng' })).toHaveAccessibleDescription(
        'Hãy chọn "Cho thuê" hoặc "Cần thuê".',
      );
      await expect(form.getByLabel('Tiêu đề')).toHaveAccessibleDescription('Tiêu đề không được để trống.');
      await form.getByRole('radio', { name: 'Cho thuê' }).check();
      await form.getByLabel('Tiêu đề').fill(title);
      await form.getByLabel('Khu vực').fill('Thanh Xuân');
      await form.getByLabel('Nội dung').fill('Có chỗ để xe');
      const price = form.getByLabel('Giá mỗi tháng');
      await price.fill('2tr5');
      await expect(price).toHaveAccessibleDescription(/2\.500\.000\s₫/);
      await price.fill('3');
      await submit.click();
      await expect(price).toHaveAccessibleDescription(
        /^Giá 3\s₫ mỗi tháng có đúng không\? Ví dụ 2,5 triệu thì gõ 2,5tr\.$/,
      );
      await expect(price).toBeFocused();
      expect(sent).toBe(0);
      await price.fill('2tr5');
      await page.getByTestId('community-photos').setInputFiles([image('mot.png'), image('hai.png')]);
      await expect(form.getByRole('img', { name: 'hai.png' })).toBeVisible();
      const id = await submitNew(page);
      await card(page, title).click();
      await expect(page).toHaveURL(`/community/${id}`);
      await expect(main(page)).toContainText(/2\.500\.000\s₫/);
      await expect(page.getByRole('button', { name: /^Xem ảnh/ })).toHaveCount(2);
    });

    test('đang viết dở mà bấm Esc thì hỏi; chọn ở lại thì chữ còn nguyên', async ({ page }) => {
      await loginDemo(page);
      await page.goto('/community');
      await postButton(page).click();
      await composer(page).getByLabel('Nội dung').fill('Viết dở');
      const asked: string[] = [];
      let leave = false;
      page.on('dialog', (d) => {
        asked.push(d.message());
        void (leave ? d.accept() : d.dismiss());
      });
      await page.keyboard.press('Escape');
      await expect.poll(() => asked.length).toBe(1);
      await expect(composer(page).getByLabel('Nội dung')).toHaveValue('Viết dở');
      leave = true;
      await page.keyboard.press('Escape');
      await expect(composer(page)).toHaveCount(0);
      await postButton(page).click();
      await expect(composer(page).getByLabel('Nội dung')).toHaveValue('');
      await page.keyboard.press('Escape');
      await expect(composer(page)).toHaveCount(0);
      expect(asked).toHaveLength(2);
    });

    test('sửa: bỏ một ảnh, thêm một ảnh, đổi giá; giá quá thấp bấm Lưu lần hai thì nhận', async ({ page }) => {
      await loginDemo(page);
      const old = [await upload(page, 'cu-1.png'), await upload(page, 'cu-2.png')];
      const id = await addPost(page, { ...ROOM, title: `Phòng để sửa ${Date.now()}`, photoIds: old });
      await page.goto(`/community/${id}`);
      await expect(main(page)).not.toContainText('Đã chỉnh sửa');
      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
      const form = composer(page);
      await expect(form.getByRole('radio', { name: 'Cho thuê' })).toBeChecked();
      await form
        .getByRole('button', { name: /^Bỏ ảnh/ })
        .first()
        .click();
      const added = page.waitForResponse('**/api/uploads');
      await page.getByTestId('community-photos').setInputFiles(image('moi.png'));
      const fresh = ((await (await added).json()) as { id: string }).id;
      await expect(form.getByRole('img', { name: 'moi.png' })).toBeVisible();
      await form.getByLabel('Giá mỗi tháng').fill('2tr8');
      await form.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(form).toHaveCount(0);
      await expect(main(page)).toContainText(/2\.800\.000\s₫/);
      await expect(main(page)).toContainText('Đã chỉnh sửa');
      expect(await photoIds(page)).toEqual([old[1], fresh]);

      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
      await form.getByLabel('Giá mỗi tháng').fill('90k');
      await form.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(form.getByLabel('Giá mỗi tháng')).toHaveAccessibleDescription(/có đúng không/);
      await form.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(form).toHaveCount(0);
      await expect(main(page)).toContainText(/90\.000\s₫/);
    });

    test('sửa trên hai máy: lưu sau không ghi đè ô và ảnh máy kia đã đổi', async ({ page }) => {
      await loginDemo(page);
      const photos = [await upload(page, 'a.png'), await upload(page, 'b.png')];
      const id = await addPost(page, { ...ROOM, title: `Phòng hai máy ${Date.now()}`, photoIds: photos });
      await page.goto(`/community/${id}`);
      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
      const other = await page.request.patch(`/api/community/posts/${id}`, {
        data: { place: 'Hà Đông', photoIds: [photos[1]] },
      });
      expect(other.ok()).toBeTruthy();
      await composer(page).getByLabel('Nội dung').fill('Đã đổi nội dung');
      await composer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(composer(page)).toHaveCount(0);
      await expect(main(page)).toContainText('Đã đổi nội dung');
      await expect(main(page)).toContainText('Hà Đông');
      expect(await photoIds(page)).toEqual([photos[1]]);
    });

    test('chọn cùng lúc một ảnh lớn rồi một ảnh nhỏ: ảnh lớn vẫn đứng đầu ở thẻ và trang chi tiết', async ({
      page,
    }) => {
      await loginDemo(page);
      const body = `Bài hai ảnh ${Date.now()}`;
      await page.goto('/community');
      await postButton(page).click();
      await composer(page).getByLabel('Nội dung').fill(body);
      const ids: Record<string, string> = {};
      page.on('response', (r) => {
        if (r.url().endsWith('/api/uploads'))
          void r.json().then((a: { id: string; name: string }) => (ids[a.name] = a.id));
      });
      await page.getByTestId('community-photos').setInputFiles([image('lon.png', 3 * 1024 * 1024), image('nho.png')]);
      await expect(composer(page).getByRole('img', { name: 'nho.png' })).toBeVisible();
      await submitNew(page);
      await expect(card(page, body).locator('img')).toHaveAttribute('src', new RegExp(ids['lon.png']));
      await card(page, body).click();
      await expect(page.getByRole('button', { name: /^Xem ảnh/ })).toHaveCount(2);
      expect(await photoIds(page)).toEqual([ids['lon.png'], ids['nho.png']]);
    });

    test('ảnh thứ hai tải hỏng: giữ chữ và ảnh đầu, chưa đăng gì; thêm lại rồi đăng thì chỉ có một bài', async ({
      page,
    }) => {
      await loginDemo(page);
      const body = `Ảnh hỏng ${Date.now()}`;
      await page.goto('/community');
      await postButton(page).click();
      const form = composer(page);
      await form.getByLabel('Nội dung').fill(body);
      let n = 0;
      await page.route('**/api/uploads', (r) => (++n === 2 ? r.abort() : r.continue()));
      await page.getByTestId('community-photos').setInputFiles([image('mot.png'), image('hai.png'), image('ba.png')]);
      await expect(form.getByRole('alert')).toContainText('Chưa tải được hai.png và 1 tệp sau đó.');
      await expect(form.getByLabel('Nội dung')).toHaveValue(body);
      await expect(form.getByRole('img')).toHaveCount(1);
      const mine = async () => {
        const res = await page.request.get('/api/community/posts/mine?limit=50');
        return ((await res.json()) as { items: { body: string }[] }).items.filter((p) => p.body === body).length;
      };
      expect(await mine()).toBe(0);
      await page.getByTestId('community-photos').setInputFiles([image('hai.png'), image('ba.png')]);
      await expect(form.getByRole('img')).toHaveCount(3);
      await expect(form.getByRole('alert')).toHaveCount(0);
      await submitNew(page);
      await expect(card(page, body)).toHaveCount(1);
      expect(await mine()).toBe(1);
    });

    test('mất kết nối khi bấm Đăng: "Bài của tôi" mở ở tab mới, chữ đã gõ còn nguyên', async ({ page, context }) => {
      await loginDemo(page);
      const body = `Mất mạng ${Date.now()}`;
      await page.goto('/community');
      await postButton(page).click();
      const form = composer(page);
      await form.getByLabel('Nội dung').fill(body);
      // Máy chủ nhận được bài nhưng câu trả lời không về tới.
      await page.route('**/api/community/posts', async (r) => {
        const res = await r.fetch();
        made.push(((await res.json()) as { id: string }).id);
        await r.abort();
      });
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      await expect(form.getByRole('alert')).toHaveText(
        'Mất kết nối. Hãy xem "Bài của tôi" trước khi đăng lại, để không đăng trùng.',
      );
      await expect(form.getByLabel('Nội dung')).toHaveValue(body);
      const opened = context.waitForEvent('page');
      await form.getByRole('link', { name: 'Bài của tôi' }).click();
      const list = await opened;
      await expect(list).toHaveURL('/community?view=mine');
      await expect(card(list, body)).toHaveCount(1);
      await expect(form.getByLabel('Nội dung')).toHaveValue(body);
    });

    test('máy chủ từ chối: hiện nguyên câu trong form, chữ còn nguyên', async ({ page }) => {
      await loginDemo(page);
      await page.goto('/community');
      await postButton(page).click();
      const form = composer(page);
      await form.getByLabel('Nội dung').fill('Học vui vcl');
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      await expect(form.getByRole('alert')).toHaveText('Nội dung có từ không phù hợp ("vcl").');
      await expect(form.getByLabel('Nội dung')).toHaveValue('Học vui vcl');
    });

    test('người khác: Lưu rồi thấy ở "Đã lưu"; Liên hệ có câu soạn sẵn, không đè chữ đang gõ', async ({
      page,
      browser,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      const { items } = (await (await page.request.get('/api/courses?q=')).json()) as {
        items: { id: string; name: string }[];
      };
      const room = await addPost(page, { ...ROOM, title: `Phòng lưu ${n}` });
      const buddy = await addPost(page, { kind: 'STUDY_BUDDY', body: `Bạn học lưu ${n}`, courseId: items[0].id });
      const tutor = await addPost(page, { kind: 'TUTOR', side: 'SEEK', body: `Gia sư lưu ${n}` });
      await page.goto('/community');
      const other = await openAs(browser, page, 'sv2@demo.test');
      const see = async (id: string, kind: string) => {
        // Đi trong trang: tải lại thì mất tin nháp.
        await other.goBack();
        await other.getByRole('link', { name: 'Về Cộng đồng' }).click();
        await tab(other, kind).click();
        await other.locator(`a[href="/community/${id}"]`).click();
        await other.getByRole('button', { name: 'Liên hệ' }).click();
        await expect(other).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
      };
      await other.goto(`/community/${room}`);
      await expect(main(other)).toContainText('Xem phòng tận nơi rồi mới đặt cọc.');
      await other.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(other.getByRole('button', { name: 'Bỏ lưu' })).toBeVisible();
      await other.getByRole('button', { name: 'Liên hệ' }).click();
      await expect(other).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
      const box = other.getByLabel('Nhập tin nhắn');
      await expect(box).toHaveValue(`Chào bạn, mình nhắn về bài "Phòng lưu ${n}" trong Cộng đồng.`);
      await see(buddy, 'Bạn học');
      await expect(box).toHaveValue(`Chào bạn, mình nhắn về bài Bạn học môn ${items[0].name} trong Cộng đồng.`);
      await box.fill('Đang gõ dở');
      await see(tutor, 'Gia sư');
      await expect(box).toHaveValue('Đang gõ dở');
      await other.goto('/community?view=saved');
      await expect(card(other, `Phòng lưu ${n}`)).toBeVisible();
      await card(other, `Phòng lưu ${n}`).click();
      await other.getByRole('button', { name: 'Bỏ lưu' }).click();
      await expect(other.getByRole('button', { name: 'Lưu', exact: true })).toBeVisible();
      await other.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(other.getByRole('heading', { level: 1, name: 'Đã lưu' })).toBeVisible();
      await expect(card(other, `Phòng lưu ${n}`)).toHaveCount(0);
      await other.context().close();
    });

    test('bài vừa xong lúc người khác đang mở: Liên hệ báo đã xong; mở lại thì bài hiện lại', async ({
      page,
      browser,
    }) => {
      await loginDemo(page);
      const title = `Phòng sắp xong ${Date.now()}`;
      const id = await addPost(page, { ...ROOM, title });
      await page.goto(`/community/${id}`);
      await expect(page.getByRole('button', { name: 'Liên hệ' })).toHaveCount(0);
      const other = await openAs(browser, page, 'sv2@demo.test');
      await other.goto(`/community/${id}`);
      await expect(other.getByRole('button', { name: 'Liên hệ' })).toBeVisible();
      await page.getByRole('button', { name: 'Đánh dấu đã xong' }).click();
      await expect(page.getByTestId('done-badge')).toHaveText('Đã xong');
      await other.getByRole('button', { name: 'Liên hệ' }).click();
      await expect(main(other).getByRole('alert')).toHaveText('Bài này đã xong.');
      await expect(other.getByTestId('done-badge')).toBeVisible();
      await expect(other.getByRole('button', { name: 'Liên hệ' })).toHaveCount(0);
      await other.context().close();

      await page.getByRole('link', { name: 'Về Cộng đồng' }).click();
      await expect(page).toHaveURL('/community?kind=ROOM');
      await expect(page.getByTestId('loading')).toHaveCount(0);
      await expect(card(page, title)).toHaveCount(0);
      await page.getByRole('link', { name: 'Bài của tôi' }).click();
      await card(page, title).click();
      await page.getByRole('button', { name: 'Mở lại' }).click();
      await expect(page.getByTestId('done-badge')).toHaveCount(0);
      await page.goto('/community?kind=ROOM');
      await expect(card(page, title)).toBeVisible();
    });

    test('bị chặn lúc đang mở bài: bấm Lưu thì nói không tìm thấy bài', async ({ page, browser }) => {
      await loginDemo(page);
      const id = await addPost(page, { ...ROOM, title: `Phòng chặn ${Date.now()}` });
      await page.goto(`/community/${id}`);
      const other = await openAs(browser, page, 'sv2@demo.test');
      const { id: otherId } = (await (await other.request.get('/api/me')).json()) as { id: string };
      await other.goto(`/community/${id}`);
      const save = other.getByRole('button', { name: 'Lưu', exact: true });
      await expect(save).toBeVisible();
      expect((await page.request.post('/api/blocks', { data: { userId: otherId } })).ok()).toBeTruthy();
      try {
        await save.click();
        await expect(main(other).getByRole('alert')).toHaveText('Không tìm thấy bài đăng này.');
        await expect(save).toHaveCount(0);
      } finally {
        await page.request.delete(`/api/blocks/${otherId}`);
      }
      await other.context().close();
    });

    test('bài cũ thiếu ô: trang chi tiết không có "null" hay nhãn trống, bấm Sửa mở được form', async ({ page }) => {
      await loginDemo(page);
      const old = {
        id: 'bai-cu',
        kind: 'ROOM',
        side: null,
        title: 'Phòng bài cũ',
        body: 'Nội dung cũ',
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
        mine: true,
        saved: false,
        canRemove: true,
      };
      await page.route('**/api/community/posts/bai-cu', (r) => r.fulfill({ json: old }));
      await page.goto('/community/bai-cu');
      await expect(page.getByRole('heading', { level: 1, name: 'Phòng bài cũ' })).toBeVisible();
      await expect(main(page)).not.toContainText(/null|Khu vực|Giá/);
      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
      const form = composer(page);
      await expect(form.getByLabel('Tiêu đề')).toHaveValue('Phòng bài cũ');
      await expect(form.getByLabel('Khu vực')).toHaveValue('');
      await form.getByLabel('Nội dung').fill('Nội dung mới');
      await form.getByRole('button', { name: 'Lưu', exact: true }).click();
      await expect(form.getByRole('radiogroup', { name: 'Bên đăng' })).toHaveAccessibleDescription(/^Hãy chọn/);
      await expect(form.getByLabel('Khu vực')).toHaveAccessibleDescription('Khu vực không được để trống.');
    });

    for (const missing of ['Bên đăng', 'Tiêu đề'])
      test(`giá quá thấp mà còn thiếu ${missing}: điền xong ô thiếu thì vẫn hỏi lại giá rồi mới đăng`, async ({
        page,
      }) => {
        await loginDemo(page);
        const title = `Phòng giá 3 ${Date.now()}`;
        await page.goto('/community?kind=ROOM');
        await postButton(page).click();
        const form = composer(page);
        let sent = 0;
        page.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith('/community/posts') && sent++));
        const submit = form.getByRole('button', { name: 'Đăng bài', exact: true });
        const fill = {
          'Bên đăng': () => form.getByRole('radio', { name: 'Cho thuê' }).check(),
          'Tiêu đề': () => form.getByLabel('Tiêu đề').fill(title),
        };
        for (const [name, run] of Object.entries(fill)) if (name !== missing) await run();
        await form.getByLabel('Khu vực').fill('Thanh Xuân');
        await form.getByLabel('Nội dung').fill('Có chỗ để xe');
        const price = form.getByLabel('Giá mỗi tháng');
        await price.fill('3');
        await submit.click();
        await expect(form.getByText(/^(Hãy chọn|Tiêu đề không được)/)).toBeVisible();
        await expect(price).not.toHaveAccessibleDescription(/có đúng không/);
        await fill[missing as keyof typeof fill]();
        await submit.click();
        await expect(price).toHaveAccessibleDescription(/^Giá 3\s₫ mỗi tháng có đúng không\?/);
        // Đổi bên đăng thì ô giá mang nghĩa khác: hỏi lại từ đầu.
        await form.getByRole('radio', { name: 'Cần thuê' }).check();
        await submit.click();
        const most = form.getByLabel('Giá tối đa mỗi tháng');
        await expect(most).toHaveAccessibleDescription(/có đúng không/);
        expect(sent).toBe(0);
        await submitNew(page);
        await expect(card(page, title)).toBeVisible();
      });

    test('giá 0: báo ngay ở ô; ở bộ lọc thì "Giá từ 0" vẫn lọc được', async ({ page }) => {
      await loginDemo(page);
      await page.goto('/community?kind=ROOM');
      await openFilters(page);
      await page.getByLabel('Giá từ').fill('0');
      await expect(page).toHaveURL('/community?kind=ROOM&from=0');
      await expect(page.getByLabel('Giá từ')).not.toHaveAttribute('aria-invalid', 'true');
      await postButton(page).click();
      const price = composer(page).getByLabel('Giá mỗi tháng');
      await price.fill('0');
      await expect(price).toHaveAccessibleDescription('Số tiền phải lớn hơn 0.');
      await expect(price).toHaveAttribute('aria-invalid', 'true');
      await price.fill('');
      await expect(price).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('Việc làm: có lương thì phải chọn tính theo gì, báo ở đúng ô; xóa lương thì đăng được luôn', async ({
      page,
    }) => {
      await loginDemo(page);
      const title = `Tuyển phục vụ ${Date.now()}`;
      await page.goto('/community?kind=JOB');
      await postButton(page).click();
      const form = composer(page);
      await form.getByRole('radio', { name: 'Tuyển người' }).check();
      await form.getByLabel('Tiêu đề').fill(title);
      await form.getByLabel('Nội dung').fill('Ca tối');
      await form.getByLabel('Lương').fill('30k');
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      const unit = form.getByLabel('Tính theo');
      await expect(unit).toHaveAccessibleDescription('Hãy chọn lương tính theo giờ, ca hay tháng.');
      await expect(unit).toBeFocused();
      await unit.selectOption('mỗi giờ');
      await expect(unit).not.toHaveAttribute('aria-invalid', 'true');
      await form.getByLabel('Lương').fill('');
      await submitNew(page);
      await expect(card(page, title)).toContainText('Lương thỏa thuận');
    });

    test('chặn người đăng ở trang chi tiết: báo đã chặn, về danh sách không thoáng thấy bài của họ', async ({
      page,
      browser,
    }) => {
      await loginDemo(page);
      const me = (await (await page.request.get('/api/me')).json()) as { id: string; name: string };
      const title = `Phòng của người bị chặn ${Date.now()}`;
      await addPost(page, { ...ROOM, title });
      await page.goto('/community');
      const other = await openAs(browser, page, 'sv2@demo.test');
      await other.goto('/community?kind=ROOM');
      await card(other, title).click();
      await openMenu(other);
      try {
        await other.getByRole('menuitem', { name: `Chặn ${me.name}` }).click();
        await other.getByRole('dialog').getByRole('button', { name: 'Chặn', exact: true }).click();
        await expect(other.getByTestId('notice')).toContainText(
          `Đã chặn ${me.name}. Muốn bỏ chặn, vào Cài đặt, mục Người đã chặn.`,
        );
        await expect(main(other).getByRole('status')).toHaveText(
          'Bạn đã chặn người đăng nên không xem bài này được nữa.',
        );
        await expect(main(other).getByText(title)).toHaveCount(0);
        await other.route('**/api/community/posts?**', async (r) => {
          await new Promise((done) => setTimeout(done, 1000));
          await r.continue();
        });
        await other.getByRole('link', { name: 'Về Cộng đồng' }).click();
        await expect(tab(other, 'Phòng trọ')).toBeVisible();
        expect(await card(other, title).count()).toBe(0);
        await expect(cards(other).or(other.getByText('Chưa có bài nào')).first()).toBeVisible();
        await expect(card(other, title)).toHaveCount(0);
      } finally {
        await other.request.delete(`/api/blocks/${me.id}`);
        await other.context().close();
      }
    });

    test('"Về Cộng đồng" về đúng chỗ đang cuộn, kể cả khi ghé hồ sơ người đăng; vào từ menu thì ở đầu trang', async ({
      page,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      for (let i = 0; i < 26; i++) await addPost(page, { ...ROOM, title: `Phòng về chỗ ${n} số ${i}.` });
      const url = `/community?kind=ROOM&q=${n}`;
      await page.goto(url);
      await expect(cards(page)).toHaveCount(20);
      await cards(page).last().scrollIntoViewIfNeeded();
      await expect(cards(page)).toHaveCount(26);
      const opened = card(page, `Phòng về chỗ ${n} số 2.`);
      await opened.scrollIntoViewIfNeeded();
      const scrollY = () => page.evaluate(() => window.scrollY);
      const at = await scrollY();
      expect(at).toBeGreaterThan(500);
      await opened.click();
      const back = page.getByRole('link', { name: 'Về Cộng đồng' });
      await expect(back).toBeInViewport();
      await back.click();
      await expect(page).toHaveURL(url);
      await expect(opened).toBeInViewport();
      expect(Math.abs((await scrollY()) - at)).toBeLessThan(5);

      await opened.click();
      await main(page).locator('article a[href^="/u/"]').click();
      await expect(page).toHaveURL(/\/u\//);
      await page.goBack();
      await back.click();
      await expect(page).toHaveURL(url);
      await expect(opened).toBeInViewport();
      await page.waitForLoadState('networkidle');
      expect(Math.abs((await scrollY()) - at)).toBeLessThan(5);

      if (width === 1280) await page.getByRole('link', { name: 'Cộng đồng', exact: true }).click();
      else {
        await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
        await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      }
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      await expect(search(page)).toHaveValue('');
      expect(await scrollY()).toBe(0);
    });

    test('bấm nút quay lại khi đang soạn: mở lại form mục đó thì chữ, ô và ảnh còn nguyên; đăng xong thì form trống', async ({
      page,
    }) => {
      await loginDemo(page);
      const title = `Phòng soạn dở ${Date.now()}`;
      await page.goto('/menu');
      const enter = async () => {
        await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
        await tab(page, 'Phòng trọ').click();
        await expect(tab(page, 'Phòng trọ')).toHaveAttribute('aria-selected', 'true');
        await postButton(page).click();
      };
      const form = composer(page);
      await enter();
      await form.getByRole('radio', { name: 'Cho thuê' }).check();
      await form.getByLabel('Tiêu đề').fill(title);
      await form.getByLabel('Giá mỗi tháng').fill('2tr5');
      await page.getByTestId('community-photos').setInputFiles(image('nhap.png'));
      await expect(form.getByRole('img', { name: 'nhap.png' })).toBeVisible();
      await page.goBack();
      await expect(tab(page, 'Bạn học')).toHaveAttribute('aria-selected', 'true');
      // Form của mục khác không đứng trên danh sách vừa đổi, và không mang chữ của mục kia.
      await expect(form).toHaveCount(0);
      await postButton(page).click();
      await expect(form.getByLabel('Nội dung')).toHaveValue('');
      await page.keyboard.press('Escape');
      await page.goBack();
      await expect(page).toHaveURL('/menu');
      await enter();
      await expect(form.getByRole('radio', { name: 'Cho thuê' })).toBeChecked();
      await expect(form.getByLabel('Tiêu đề')).toHaveValue(title);
      await expect(form.getByLabel('Giá mỗi tháng')).toHaveValue('2tr5');
      await expect(form.getByRole('img', { name: 'nhap.png' })).toBeVisible();
      await form.getByLabel('Khu vực').fill('Thanh Xuân');
      await form.getByLabel('Nội dung').fill('Có chỗ để xe');
      await submitNew(page);
      await expect(card(page, title).locator('img')).toBeVisible();
      await postButton(page).click();
      await expect(form.getByLabel('Tiêu đề')).toHaveValue('');
      await expect(form.getByRole('img')).toHaveCount(0);
    });

    test('bấm nút quay lại lúc đang gửi: bài vẫn lên một lần, trang vừa về không bị đổi địa chỉ', async ({ page }) => {
      await loginDemo(page);
      const body = `Gửi rồi quay lại ${Date.now()}`;
      await page.goto('/menu');
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await postButton(page).click();
      await composer(page).getByLabel('Nội dung').fill(body);
      await page.route('**/api/community/posts', async (r) => {
        const res = await r.fetch();
        await new Promise((done) => setTimeout(done, 1000));
        await r.fulfill({ response: res });
      });
      const sent = submitNew(page);
      await expect(composer(page).getByRole('button', { name: 'Đang đăng…' })).toBeVisible();
      await page.goBack();
      await sent;
      await page.waitForTimeout(500);
      await expect(page).toHaveURL('/menu');
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await expect(card(page, body)).toHaveCount(1);
      await postButton(page).click();
      await expect(composer(page).getByLabel('Nội dung')).toHaveValue('');
    });

    test('đang gửi mà quay lại rồi mở form: không có bài đang gửi để gửi lần nữa; bài lên thì tự hiện, chữ mới gõ còn nguyên', async ({
      page,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      await page.goto('/menu');
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await postButton(page).click();
      const form = composer(page);
      await form.getByLabel('Nội dung').fill(`Bài gửi chậm ${n}`);
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      await page.route('**/api/community/posts', async (r) => (await held, r.continue()));
      const sent = submitNew(page);
      await expect(form.getByRole('button', { name: 'Đang đăng…' })).toBeVisible();
      await page.goBack();
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await expect(cards(page).or(page.getByText('Chưa có bài nào')).first()).toBeVisible();
      await postButton(page).click();
      await expect(form.getByLabel('Nội dung')).toHaveValue('');
      await form.getByLabel('Nội dung').fill(`Bài thứ hai ${n}`);
      release();
      await sent;
      await expect(card(page, `Bài gửi chậm ${n}`)).toHaveCount(1);
      await expect(form.getByLabel('Nội dung')).toHaveValue(`Bài thứ hai ${n}`);
      await submitNew(page);
      await expect(card(page, `Bài thứ hai ${n}`)).toHaveCount(1);
      await expect(card(page, `Bài gửi chậm ${n}`)).toHaveCount(1);
      await postButton(page).click();
      await expect(form.getByLabel('Nội dung')).toHaveValue('');
    });

    test('mất kết nối sau khi đã quay lại: nháp trở về kèm câu nhắc, không đè chữ mới gõ; đồng ý bỏ thì hết', async ({
      page,
    }) => {
      await loginDemo(page);
      const n = Date.now();
      page.on('dialog', (d) => void d.accept());
      await page.goto('/menu');
      const enter = async () => {
        await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
        await postButton(page).click();
      };
      const form = composer(page);
      const body = form.getByLabel('Nội dung');
      const lost = form.getByRole('alert').filter({ hasText: 'Mất kết nối. Hãy xem "Bài của tôi"' });
      await enter();
      await body.fill(`Bài mất mạng ${n}`);
      let release = () => {};
      const held = new Promise<void>((done) => (release = done));
      await page.route('**/api/community/posts', async (r) => (await held, r.abort()));
      const failed = page.waitForEvent('requestfailed', (r) => r.method() === 'POST');
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      await expect(form.getByRole('button', { name: 'Đang đăng…' })).toBeVisible();
      await page.goBack();
      await enter();
      await body.fill(`Bài mới gõ ${n}`);
      release();
      await failed;
      await expect(body).toHaveValue(`Bài mới gõ ${n}`);
      await expect(lost).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(form).toHaveCount(0);

      // Bài gửi hỏng vẫn còn, và câu nhắc theo nó qua mỗi lần rời trang.
      await postButton(page).click();
      await expect(body).toHaveValue(`Bài mất mạng ${n}`);
      await expect(lost).toBeVisible();
      await page.goBack();
      await enter();
      await expect(body).toHaveValue(`Bài mất mạng ${n}`);
      await expect(lost).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(form).toHaveCount(0);
      await postButton(page).click();
      await expect(body).toHaveValue('');
      await expect(lost).toHaveCount(0);
    });

    test('đang sửa mà bài bị xóa ở nơi khác: đóng form thì thấy lý do, không còn nút bấm', async ({ page }) => {
      await loginDemo(page);
      const id = await addPost(page, { ...ROOM, title: `Phòng mất lúc sửa ${Date.now()}` });
      await page.goto(`/community/${id}`);
      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
      await expect(composer(page)).toBeVisible();
      expect((await page.request.delete(`/api/community/posts/${id}`)).ok()).toBeTruthy();
      await page.keyboard.press('Escape');
      await expect(main(page).getByRole('alert')).toHaveText('Không tìm thấy bài đăng này.');
      await expect(page.getByRole('button', { name: 'Đánh dấu đã xong' })).toHaveCount(0);
    });

    test('ảnh trong bài soạn dở không dùng được nữa: lỗi hiện rõ, bỏ ảnh ra thì đăng được', async ({ page }) => {
      await loginDemo(page);
      const body = `Ảnh đã mất ${Date.now()}`;
      await page.goto('/menu');
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await postButton(page).click();
      const form = composer(page);
      await form.getByLabel('Nội dung').fill(body);
      const uploaded = page.waitForResponse('**/api/uploads');
      await page.getByTestId('community-photos').setInputFiles(image('mat.png'));
      const { id } = (await (await uploaded).json()) as { id: string };
      await expect(form.getByRole('img', { name: 'mat.png' })).toBeVisible();
      await page.goBack();
      // Ảnh đã nằm trong bài khác thì máy chủ từ chối y như khi ảnh đã bị dọn.
      await addPost(page, { kind: 'STUDY_BUDDY', body: 'Bài giữ ảnh', photoIds: [id] });
      await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
      await postButton(page).click();
      await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
      await expect(form.getByRole('alert')).toContainText('Hãy bỏ ảnh đó rồi thêm lại');
      await expect(form.getByLabel('Nội dung')).toHaveValue(body);
      await form.getByRole('button', { name: 'Bỏ ảnh mat.png' }).click();
      await submitNew(page);
      await expect(card(page, body)).toHaveCount(1);
    });

    test('tiêu điểm: chọn môn, bỏ môn, bỏ ảnh thì về chỗ gần đó', async ({ page }) => {
      await loginDemo(page);
      const { items } = (await (await page.request.get('/api/courses?q=')).json()) as {
        items: { code: string; name: string }[];
      };
      await page.goto('/community');
      await postButton(page).click();
      const form = composer(page);
      await expect(form.getByLabel('Nội dung')).toBeFocused();
      await form.getByLabel('Môn học').fill(items[0].code);
      await form.getByRole('button', { name: `${items[0].code} - ${items[0].name}` }).press('Enter');
      const drop = form.getByRole('button', { name: 'Bỏ môn đã chọn' });
      await expect(drop).toBeFocused();
      await drop.press('Enter');
      await expect(form.getByLabel('Môn học')).toBeFocused();
      await page.getByTestId('community-photos').setInputFiles([image('mot.png'), image('hai.png')]);
      await form.getByRole('button', { name: 'Bỏ ảnh hai.png' }).press('Enter');
      await expect(form.getByRole('button', { name: 'Bỏ ảnh mot.png' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(form.getByRole('button', { name: /^Thêm ảnh/ })).toBeFocused();
    });

    test('bài bị xóa lúc người khác đang mở: bấm gì cũng chỉ còn một câu lý do, không hỏi máy chủ hai lần', async ({
      page,
      browser,
    }) => {
      await loginDemo(page);
      await page.goto('/community');
      const other = await openAs(browser, page, 'sv2@demo.test');
      for (const name of ['Liên hệ', 'Bỏ lưu']) {
        const id = await addPost(page, { ...ROOM, title: `Phòng biến mất ${Date.now()}` });
        expect((await other.request.post(`/api/community/posts/${id}/save`)).ok()).toBeTruthy();
        await other.goto(`/community/${id}`);
        await expect(other.getByRole('button', { name })).toBeVisible();
        expect((await page.request.delete(`/api/community/posts/${id}`)).ok()).toBeTruthy();
        let reads = 0;
        other.on('request', (r) => void (r.method() === 'GET' && r.url().endsWith(`/posts/${id}`) && reads++));
        await other.getByRole('button', { name }).click();
        await expect(other.getByRole('button', { name })).toHaveCount(0);
        await expect(main(other).getByRole('alert')).toHaveText('Không tìm thấy bài đăng này.');
        await expect(other.getByTestId('community-post')).toHaveCount(0);
        await expect(other.getByRole('link', { name: 'Về Cộng đồng' })).toHaveCount(1);
        expect(reads).toBe(1);
      }
      await other.context().close();
    });

    test('xóa bài của mình: hỏi lại, rồi về danh sách không còn bài', async ({ page }) => {
      await loginDemo(page);
      const title = `Phòng để xóa ${Date.now()}`;
      await addPost(page, { ...ROOM, title });
      await page.goto('/community?kind=ROOM');
      await card(page, title).click();
      await openMenu(page);
      await page.getByRole('menuitem', { name: 'Xóa' }).click();
      await page
        .getByRole('dialog', { name: 'Xóa bài đăng?' })
        .getByRole('button', { name: 'Xóa', exact: true })
        .click();
      await expect(page).toHaveURL('/community?kind=ROOM');
      await expect(page.getByTestId('loading')).toHaveCount(0);
      await expect(card(page, title)).toHaveCount(0);
    });
  });

for (const how of ['link', 'nút quay lại của trình duyệt']) {
  const goBack = (page: Page) =>
    how === 'link' ? page.getByRole('link', { name: 'Về Cộng đồng' }).click() : page.goBack();
  const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

  test(`375px, khung lọc đang mở, về bằng ${how}: khung còn mở, đúng chỗ đang xem; tải lại trang thì khung gập`, async ({
    page,
  }) => {
    await loginDemo(page);
    const n = Date.now();
    for (let i = 0; i < 14; i++) await addPost(page, { ...ROOM, title: `Phòng lọc mở ${n} số ${i}.` });
    await page.goto(`/community?kind=ROOM&q=${n}`);
    await openFilters(page);
    await expect(page.getByLabel('Bên đăng')).toBeVisible();
    const opened = card(page, `Phòng lọc mở ${n} số 2.`);
    await opened.scrollIntoViewIfNeeded();
    const at = await scrollY(page);
    expect(at).toBeGreaterThan(500);
    await opened.click();
    await expect(page.getByTestId('community-post')).toBeVisible();
    await goBack(page);
    await expect(opened).toBeInViewport();
    await page.waitForLoadState('networkidle');
    expect(Math.abs((await scrollY(page)) - at)).toBeLessThan(5);
    await expect(page.getByLabel('Bên đăng')).toBeVisible();
    await page.reload();
    await expect(search(page)).toBeVisible();
    await expect(page.getByLabel('Bên đăng')).toBeHidden();
  });

  test(`375px, chặn người đăng của bài ở sâu trong danh sách, về bằng ${how}: ở đầu trang`, async ({
    page,
    browser,
  }) => {
    await loginDemo(page);
    const n = Date.now();
    await page.goto('/community');
    const other = await openAs(browser, page, 'sv2@demo.test');
    const author = (await (await other.request.get('/api/me')).json()) as { id: string; name: string };
    const title = `Phòng người bị chặn ${n}`;
    const res = await other.request.post('/api/community/posts', { data: { ...ROOM, title } });
    const { id } = (await res.json()) as { id: string };
    try {
      for (let i = 0; i < 26; i++) await addPost(page, { ...ROOM, title: `Phòng còn lại ${n} số ${i}.` });
      await page.goto(`/community?kind=ROOM&q=${n}`);
      await expect(cards(page)).toHaveCount(20);
      await cards(page).last().scrollIntoViewIfNeeded();
      await card(page, title).click();
      await openMenu(page);
      await page.route('**/api/community/posts?**', async (r) => {
        await new Promise((done) => setTimeout(done, 300));
        await r.continue();
      });
      await page.getByRole('menuitem', { name: `Chặn ${author.name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Chặn', exact: true }).click();
      await expect(main(page).getByRole('status')).toContainText('Bạn đã chặn người đăng');
      await goBack(page);
      await expect(cards(page).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await scrollY(page)).toBe(0);
      await expect(card(page, title)).toHaveCount(0);
    } finally {
      await page.request.delete(`/api/blocks/${author.id}`);
      await other.request.delete(`/api/community/posts/${id}`);
      await other.context().close();
    }
  });
}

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

test('mục nào cũng đăng được; Đồ thất lạc nhắc giữ kín đặc điểm và che số thẻ', async ({ page }) => {
  await loginDemo(page);
  for (const kind of ['STUDY_BUDDY', 'TUTOR', 'ROOM', 'ROOMMATE', 'LOST_FOUND', 'JOB']) {
    await page.goto(`/community?kind=${kind}`);
    await postButton(page).click();
    await expect(composer(page).getByLabel('Nội dung')).toBeVisible();
  }
  await page.goto('/community?kind=LOST_FOUND');
  await postButton(page).click();
  const form = composer(page);
  const keep = form.getByText('Đừng ghi hết đặc điểm. Hãy hỏi người nhận trước khi trả.');
  const cover = form.getByText('Che số thẻ sinh viên, căn cước trong ảnh trước khi đăng.');
  await form.getByRole('radio', { name: 'Bị mất' }).check();
  await expect(cover).toBeVisible();
  await expect(keep).toHaveCount(0);
  await form.getByRole('radio', { name: 'Nhặt được' }).check();
  await expect(cover).toBeVisible();
  await expect(keep).toBeVisible();
  const title = `Nhặt được ví ${Date.now()}`;
  await form.getByLabel('Tiêu đề').fill(title);
  await form.getByLabel('Nơi nhặt được').fill('Căng tin');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  await expect(form.getByLabel('Ngày nhặt được')).toHaveAttribute('max', today);
  await form.getByLabel('Ngày nhặt được').fill(today);
  await form.getByLabel('Nội dung').fill('Ví màu nâu');
  const id = await submitNew(page);
  const small = await main(page)
    .locator('a, button')
    .evaluateAll((els) => els.filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 44).length);
  expect(small).toBe(0);

  await loginDemo(page, 'sv2@demo.test');
  await page.goto(`/community/${id}`);
  await expect(main(page)).toContainText('Hãy tả đặc điểm món đồ để người nhặt biết đúng là của bạn.');
  await loginDemo(page);
});

test('375×667: form và trang chi tiết không tràn ngang, vùng bấm đủ 44px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await loginDemo(page);
  const long = 'Phongtrokhepkingancongtruongcobancong'.repeat(3);
  const photoIds = [await upload(page, 'a.png')];
  const id = await addPost(page, { ...ROOM, title: long, place: long.slice(0, 100), photoIds });
  // Mép phải vượt màn hình là tràn, kể cả khi khung ngoài đã cắt bớt.
  const tooWide = (box: Locator) =>
    box.evaluate((d) =>
      [...d.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > 375).map((e) => e.outerHTML),
    );
  await page.goto(`/community/${id}`);
  await expect(main(page).getByRole('heading', { name: long })).toBeVisible();
  expect(await tooWide(main(page))).toEqual([]);
  await openMenu(page);
  await page.getByRole('menuitem', { name: 'Sửa bài' }).click();
  await expect(composer(page).getByLabel('Tiêu đề')).toBeVisible();
  const small = await composer(page)
    .locator('button, input:not([type=file], [type=radio]), select, label:has(input[type=radio])')
    .evaluateAll((els) =>
      els
        .filter((e) => e.checkVisibility())
        .map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height)] as const)
        .filter(([, h]) => h < 44),
    );
  expect(small).toEqual([]);
  expect(await tooWide(composer(page))).toEqual([]);
});

test('375px, chữ phóng 200%: nút và ô chọn bên đăng không tràn khung', async ({ page }) => {
  await loginDemo(page);
  const id = await addPost(page, { ...ROOM, title: `Phòng chữ to ${Date.now()}` });
  await loginDemo(page, 'sv2@demo.test');
  /** Chữ hay nút lòi ra khỏi khung chứa nó. */
  const spills = (box: Locator, items: string) =>
    box.evaluate((d, items) => {
      const edge = d.getBoundingClientRect().right;
      return [...d.querySelectorAll<HTMLElement>(items)]
        .filter((e) => e.getBoundingClientRect().right > edge || e.scrollWidth > e.clientWidth)
        .map((e) => e.textContent);
    }, items);
  const zoom = () => page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
  await page.goto(`/community/${id}`);
  await expect(page.getByRole('button', { name: 'Liên hệ' })).toBeVisible();
  await zoom();
  expect(await spills(page.getByTestId('community-post'), 'button')).toEqual([]);
  for (const kind of ['ROOMMATE', 'JOB']) {
    await page.goto(`/community?kind=${kind}`);
    await zoom();
    await postButton(page).click();
    await expect(composer(page).getByRole('radiogroup')).toBeVisible();
    expect(await spills(composer(page), 'label')).toEqual([]);
  }
  await loginDemo(page);
});

test('1280×800, gửi form trống: thấy cả nhãn "Bên đăng", không bị thanh tiêu đề che', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await loginDemo(page);
  for (const kind of ['ROOM', 'JOB']) {
    await page.goto(`/community?kind=${kind}`);
    await postButton(page).click();
    const form = composer(page);
    await form.getByRole('button', { name: 'Đăng bài', exact: true }).click();
    await expect(form.getByText(/^Hãy chọn "/)).toBeInViewport();
    const label = (await form.getByText('Bên đăng', { exact: true }).boundingBox())!;
    const title = (await form.getByRole('button', { name: 'Đóng' }).boundingBox())!;
    expect(label.y).toBeGreaterThan(title.y + title.height);
  }
});

test('đăng xuất rồi vào bằng tài khoản khác: không thấy bài soạn dở của người trước', async ({ page }) => {
  await loginDemo(page);
  // Đi trong trang, không tự tải lại: chỉ có việc đăng xuất mới được xóa bộ nhớ.
  await page.goto('/menu');
  await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
  await postButton(page).click();
  await composer(page).getByLabel('Nội dung').fill('Của người trước');
  await page.goBack();
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill('sv2@demo.test');
  await page.getByLabel('Mã truy cập').fill(process.env.DEMO_PASSCODE ?? 'demo-passcode');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Menu' }).click();
  await main(page).getByRole('link', { name: 'Cộng đồng' }).click();
  await postButton(page).click();
  await expect(composer(page).getByLabel('Nội dung')).toHaveValue('');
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
