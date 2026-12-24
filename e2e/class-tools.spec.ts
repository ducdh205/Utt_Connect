import { expect, test, type Page } from '@playwright/test';
import { expectFocusKept, loginDemo } from './helpers';

test('giảng viên tạo hạn nộp, /calendar hiện theo tuần và ngày', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  const title = `Hạn thử e2e ${Date.now()}`;
  const dueAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const res = await page.request.post(`/api/sections/${items[0].id}/deadlines`, { data: { title, kind: 'SUBMISSION', dueAt } });
  expect(res.status()).toBe(201);

  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: 'Lịch hạn nộp' })).toBeVisible();
  await expect(page.getByTestId('calendar-week').first()).toBeVisible();
  const item = page.getByTestId('deadline-item').filter({ hasText: title });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Nộp bài');
  const link = item.getByRole('link');
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await link.click();
  await expect(page).toHaveURL(/tab=deadlines/);
  await expect(page.getByTestId('deadline-item').filter({ hasText: title })).toBeVisible();
});

test('thẻ bình chọn trong chat: tạo, bỏ phiếu, đổi phiếu', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const convs = (await (await page.request.get('/api/conversations?limit=100')).json()) as { items: { id: string; type: string }[] };
  const section = convs.items.find((c) => c.type === 'SECTION')!;
  await page.goto(`/chat/${section.id}`);
  await page.getByRole('button', { name: 'Tạo bình chọn' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo bình chọn' });
  await dialog.getByLabel('Câu hỏi').fill('Học bù vào buổi nào?');
  await dialog.getByLabel('Lựa chọn 1').fill('Thứ Bảy');
  await dialog.getByLabel('Lựa chọn 2').fill('Chủ nhật');
  await dialog.getByRole('button', { name: 'Đăng bình chọn' }).click();
  await expect(dialog).toHaveCount(0);

  const card = page.getByTestId('poll-card').last();
  await expect(card).toContainText('Học bù vào buổi nào?');
  await card.getByRole('button', { name: /Thứ Bảy/ }).click();
  await expect(card.getByRole('button', { name: /Thứ Bảy/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('1 phiếu');
  await card.getByRole('button', { name: /Chủ nhật/ }).click();
  await expect(card.getByRole('button', { name: /Chủ nhật/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('1 phiếu');
  const box = await card.getByRole('button', { name: /Chủ nhật/ }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

interface Section {
  id: string;
  status: string;
  course: { name: string };
}
const sections = async (page: Page) =>
  ((await (await page.request.get('/api/sections')).json()) as { items: Section[] }).items;
const LIST = /\/api\/sections$/;
const detail = (id: string) => new RegExp(`/api/sections/${id}$`);
const later = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const refresh = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

test('trang lớp: thứ tự tab, mở ra là Thông báo, ?tab=chat vẫn mở Trò chuyện, nhìn biết còn mục bên phải', async ({ page }) => {
  await loginDemo(page);
  const [{ id }] = await sections(page);
  await page.goto(`/classes/${id}`);
  const tabs = page.getByRole('tablist', { name: 'Nội dung lớp' }).getByRole('tab');
  await expect(tabs).toHaveText(['Thông báo', 'Hạn nộp', 'Trò chuyện', 'Tài liệu', 'Thành viên', 'Nhóm']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Thông báo của lớp' })).toBeVisible();
  // Một tab bị mép phải cắt ngang.
  const cut = await tabs.evaluateAll((all) =>
    all.some((t) => t.getBoundingClientRect().left < innerWidth - 32 && t.getBoundingClientRect().right > innerWidth),
  );
  expect(cut).toBe(true);
  await page.goto(`/classes/${id}?tab=chat`);
  await expect(page.getByRole('tab', { name: 'Trò chuyện' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('open-chat')).toBeVisible();
});

test('thẻ lớp có hạn gần nhất của đúng lớp đó; lớp không có thì nói chưa có; tải hỏng thì không nói là chưa có', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const [a, b] = await sections(page);
  const due = (id: string, days: number, sectionId: string, title: string) => ({
    id, sectionId, title, kind: 'SUBMISSION', courseName: 'x', sectionCode: '01',
    dueAt: new Date(Date.now() + days * 86_400_000).toISOString(),
  });
  await page.route('**/api/deadlines', (r) =>
    r.fulfill({ json: { items: [due('1', -0.01, a.id, 'Đã qua rồi'), due('2', 2, a.id, 'Bài tập 3'), due('3', 9, a.id, 'Bài xa')] } }),
  );
  await page.goto('/classes');
  const card = (s: Section) => page.locator(`a[data-testid=section-card][href="/classes/${s.id}"]`);
  await expect(card(a)).toContainText('Bài tập 3');
  await expect(card(a)).toContainText('Còn 2 ngày');
  await expect(card(a)).not.toContainText('Bài xa');
  await expect(card(b)).toContainText('Chưa có hạn nộp');

  await page.route('**/api/deadlines', (r) => r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'x' } }));
  await page.reload();
  await expect(card(b)).toContainText('Chưa tải được hạn nộp');
});

test('bấm thẻ thì tên lớp hiện ngay dù mạng chậm; mở thẳng thì có khung chờ; quay lại thấy danh sách ngay', async ({ page }) => {
  await loginDemo(page);
  const [s] = await sections(page);
  await page.goto('/classes');
  await expect(page.getByTestId('section-card').first()).toBeVisible();
  const slow = async (r: import('@playwright/test').Route) => {
    await later(1000);
    await r.continue();
  };
  await page.route(detail(s.id), slow);
  await page.route(LIST, slow);
  const loaded = page.waitForResponse(detail(s.id));
  let done = false;
  void loaded.then(() => (done = true));
  await page.getByTestId('section-card').first().click();
  await expect(page.getByRole('heading', { level: 1, name: s.course.name })).toBeVisible();
  expect(done, 'tên hiện trước khi máy chủ trả lời').toBe(false);
  await loaded;

  await page.getByRole('link', { name: 'Về danh sách lớp' }).click();
  await expect(page.getByTestId('section-card').first()).toBeVisible({ timeout: 700 });
  await expect(page.getByTestId('loading')).toHaveCount(0);

  await page.goto(`/classes/${s.id}`);
  await expect(page.getByTestId('loading').first()).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: s.course.name })).toBeVisible();
});

test('giảng viên tạo hạn nộp ở trang lớp rồi sang Lịch là thấy; chữ đang gõ còn nguyên khi trang tự làm mới', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const [{ id }] = await sections(page);
  await page.goto('/calendar');
  await expect(page.getByRole('heading', { name: 'Lịch hạn nộp' })).toBeVisible();
  await page.goto(`/classes/${id}?tab=deadlines`);
  const title = `Hạn từ trang lớp ${Date.now()}`;
  await page.getByLabel('Tiêu đề').fill(title);
  const again = page.waitForResponse(/\/deadlines$/);
  await refresh(page);
  await again;
  await expect(page.getByLabel('Tiêu đề')).toHaveValue(title);
  const vn = new Date(Date.now() + 5 * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 16);
  await page.getByLabel('Hạn (giờ Việt Nam)').fill(vn);
  await page.getByRole('button', { name: 'Tạo hạn nộp' }).click();
  await expect(page.getByTestId('deadline-item').filter({ hasText: title })).toBeVisible();
  await expect(page.getByLabel('Tiêu đề')).toHaveValue('');
  await page.getByTestId('bottom-nav').getByRole('link', { name: 'Lịch' }).click();
  await expect(page.getByTestId('deadline-item').filter({ hasText: title })).toBeVisible();
});

test('lớp vừa lưu trữ mà danh sách còn cũ: không lộ nút cũ, chỉ còn "chỉ đọc"', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const [s] = await sections(page);
  await page.goto('/classes');
  await page.route(detail(s.id), async (r) => {
    const res = await r.fetch();
    await later(1000);
    await r.fulfill({ response: res, json: { ...(await res.json()), status: 'ARCHIVED' } });
  });
  await page.getByTestId('section-card').filter({ hasText: s.course.name }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: s.course.name })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thông báo của lớp' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kết thúc môn' })).toHaveCount(0);
  await expect(page.getByLabel('Đăng thông báo cho cả lớp')).toHaveCount(0);
  await expect(page.getByTestId('archived-banner')).toHaveText('Lớp đã lưu trữ, chỉ đọc');
  await expect(page.getByLabel('Đăng thông báo cho cả lớp')).toHaveCount(0);
});

test('quản trị viên mở lớp mình không học: nói rõ không thuộc kênh, mục khác vẫn dùng được', async ({ browser, page }) => {
  const other = await browser.newPage();
  await loginDemo(other, 'gv1@demo.test');
  const [{ id }] = await sections(other);
  await other.close();
  await loginDemo(page, 'admin@demo.test');
  await page.goto(`/classes/${id}`);
  await expect(page.getByText('Bạn không thuộc kênh thông báo của lớp này.')).toBeVisible();
  await page.getByRole('tab', { name: 'Hạn nộp' }).click();
  await expect(page.getByRole('button', { name: 'Tạo hạn nộp' })).toBeVisible();
  await page.getByRole('tab', { name: 'Thành viên' }).click();
  await page.getByTestId('member-row').first().getByRole('button').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /lớp trưởng/ })).toBeVisible();
});

for (const [name, path, api, message, shown] of [
  ['danh sách lớp', '/classes', LIST, 'Không tải được danh sách lớp.', 'section-card'],
  ['trang lớp', '/classes/ID', /\/api\/sections\/[^/]+$/, 'Không tải được thông tin lớp.', 'course-link'],
  ['thành viên', '/classes/ID?tab=members', /\/api\/sections\/[^/]+(\/members)?$/, 'Không tải được', 'member-row'],
  ['hạn nộp', '/classes/ID?tab=deadlines', /\/api\/sections\/[^/]+\/deadlines$/, 'Không tải được hạn nộp.', 'deadline-item'],
  ['nhóm', '/classes/ID?tab=groups', /\/api\/sections\/[^/]+\/groups$/, 'Không tải được danh sách nhóm.', 'group-card'],
  ['thông báo', '/classes/ID?tab=announcements', /\/api\/conversations\/[^/]+\/messages\?/, 'Không tải được thông báo.', 'announcement'],
] as const)
  test(`lớp học, ${name}: tải chậm có khung chờ, hỏng có "Thử lại" và bấm thì hiện lại`, async ({ page }) => {
    await loginDemo(page, 'gv1@demo.test');
    const [{ id }] = await sections(page);
    const conv = ((await (await page.request.get('/api/conversations?limit=100')).json()) as {
      items: { id: string; type: string; sectionId: string }[];
    }).items.find((c) => c.type === 'ANNOUNCEMENT' && c.sectionId === id)!;
    if (shown === 'announcement')
      await page.request.post(`/api/conversations/${conv.id}/messages`, {
        data: { clientId: crypto.randomUUID(), body: 'Thông báo thử tải lại' },
      });
    if (shown === 'deadline-item')
      await page.request.post(`/api/sections/${id}/deadlines`, {
        data: { title: 'Hạn thử tải lại', kind: 'EXAM', dueAt: new Date(Date.now() + 6 * 86_400_000).toISOString() },
      });
    if (shown === 'group-card')
      await page.route(api, (r) =>
        r.fulfill({ json: { items: [{ id: 'g', name: 'Nhóm 1', members: [{ id: 'm', name: 'An' }], conversationId: null }] } }),
      );
    let broken = true;
    await page.route(api, async (r) => {
      if (!broken) return r.fallback();
      await later(600);
      await r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } });
    });
    await page.goto(path.replace('ID', id));
    await expect(page.getByTestId('loading').first()).toBeVisible();
    await expect(page.getByRole('main').getByRole('alert').filter({ hasText: message })).toBeVisible();
    await expect(page.getByTestId(shown)).toHaveCount(0);
    broken = false;
    await page.getByRole('button', { name: 'Thử lại', exact: true }).first().click();
    await expect(page.getByTestId(shown).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
  });

test('chữ phóng to 200% ở 375px: danh sách lớp, trang lớp không tràn ngang, tên thành viên đọc được hết', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const [{ id }] = await sections(page);
  for (const [path, shown] of [
    ['/classes', 'section-card'],
    [`/classes/${id}`, 'course-link'],
    [`/classes/${id}?tab=deadlines`, 'course-link'],
    [`/classes/${id}?tab=members`, 'member-row'],
    [`/classes/${id}?tab=groups`, 'course-link'],
  ]) {
    await page.goto(path);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await expect(page.getByTestId(shown).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
    if (shown !== 'member-row') continue;
    const cut = await page
      .getByTestId('member-row')
      .locator('span')
      .evaluateAll((all) => all.some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible'));
    expect(cut, 'tên bị cắt').toBe(false);
  }
});

test('điện thoại: bấm thẻ lớp thì bìa nở thành đầu trang, quay lại thì thu về', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  await page.goto('/classes');
  await expect(page.getByTestId('section-card').first()).toBeVisible();
  // Khung nhìn đổi cỡ giữa chừng (trang tràn ngang) thì trình duyệt bỏ hiệu ứng.
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    const ran: string[] = ((window as unknown as { ran: string[] }).ran = []);
    document.startViewTransition = (update) => {
      const t = start(update);
      t.ready.then(() => ran.push('chạy'), (e) => ran.push(String(e)));
      return t;
    };
  });
  const ran = () => page.evaluate(() => (window as unknown as { ran: string[] }).ran);
  await page.getByTestId('section-card').first().click();
  await expect.poll(ran).toEqual(['chạy']);
  await page.waitForTimeout(600);
  await page.getByRole('link', { name: 'Về danh sách lớp' }).click();
  await expect.poll(ran).toEqual(['chạy', 'chạy']);
});

/** Lớp đầu tiên gv1 dạy và kênh Thông báo của lớp đó. */
async function taught(page: Page) {
  await loginDemo(page, 'gv1@demo.test');
  const [{ id }] = await sections(page);
  const { items } = (await (await page.request.get('/api/conversations?limit=100')).json()) as {
    items: { id: string; type: string; sectionId: string }[];
  };
  return { id, channel: items.find((c) => c.type === 'ANNOUNCEMENT' && c.sectionId === id)!.id };
}

test('tab Thông báo: tin có ảnh, tệp, ghi âm và bình chọn đều hiện đủ', async ({ page }) => {
  const { id, channel } = await taught(page);
  const tag = `Có tệp ${Date.now()}`;
  const file = { size: 10, url: '' };
  await page.route(/\/api\/conversations\/[^/]+\/messages\?/, async (r) => {
    const res = await r.fetch();
    const json = (await res.json()) as { items: { body: string; attachments: object[] }[] };
    const m = json.items.find((x) => x.body === tag)!;
    m.body = '';
    m.attachments = [
      { ...file, id: 'a1', name: 'so-do.png', mime: 'image/png' },
      { ...file, id: 'a2', name: 'de-cuong.pdf', mime: 'application/pdf' },
      { ...file, id: 'a3', name: 'loi-dan.webm', mime: 'audio/webm' },
    ];
    await r.fulfill({ response: res, json });
  });
  const seconds = 20;
  const wav = Buffer.alloc(44 + 8000 * seconds, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  await page.route('**/api/attachments/a3/content', (r) => r.fulfill({ contentType: 'audio/wav', body: wav }));
  await page.request.post(`/api/conversations/${channel}/messages`, { data: { clientId: crypto.randomUUID(), body: tag } });
  const poll = await page.request.post(`/api/conversations/${channel}/polls`, {
    data: { question: `Học bù hôm nào ${tag}?`, options: ['Thứ Bảy', 'Chủ nhật'] },
  });
  expect(poll.ok()).toBeTruthy();
  await page.goto(`/classes/${id}`);
  const items = page.getByTestId('announcement');
  await expect(items.first().getByRole('button', { name: /Thứ Bảy/ })).toBeVisible();
  await items.first().getByRole('button', { name: /Chủ nhật/ }).click();
  await expect(items.first().getByRole('button', { name: /Chủ nhật/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(items.nth(1).getByRole('img', { name: 'so-do.png' })).toBeAttached();
  await expect(items.nth(1).getByRole('link', { name: 'de-cuong.pdf' })).toBeVisible();
  const voice = items.nth(1).getByLabel('Tin nhắn thoại');
  await expect(voice).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  // Sang tab khác thì không còn nút dừng nên ghi âm phải tự dừng; quay lại thì nghe tiếp từ chỗ đó.
  const paused = () => voice.evaluate((a: HTMLAudioElement) => a.paused);
  await voice.evaluate((a: HTMLAudioElement) => a.play());
  await expect.poll(() => voice.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.2);
  expect(await paused()).toBe(false);
  await page.getByRole('tab', { name: 'Hạn nộp' }).click();
  await expect(voice).toBeHidden();
  expect(await voice.evaluate((a: HTMLAudioElement) => [a.paused, a.currentTime > 0])).toEqual([true, true]);
});

test('trang lớp: sang tab khác rồi quay lại, thông báo và hạn nộp đang gõ còn nguyên', async ({ page }) => {
  const { id } = await taught(page);
  await page.goto(`/classes/${id}`);
  const tab = (name: string) => page.getByRole('tab', { name }).click();
  await page.getByLabel('Đăng thông báo cho cả lớp').fill('Mai nghỉ học');
  await tab('Hạn nộp');
  await page.getByLabel('Tiêu đề').fill('Bài 3');
  await page.getByLabel('Loại').selectOption('EXAM');
  await page.getByLabel('Hạn (giờ Việt Nam)').fill('2030-01-02T10:00');
  await tab('Thông báo');
  await expect(page.getByLabel('Đăng thông báo cho cả lớp')).toHaveValue('Mai nghỉ học');
  await expect(page.getByLabel('Tiêu đề')).toBeHidden();
  await tab('Hạn nộp');
  await expect(page.getByLabel('Tiêu đề')).toHaveValue('Bài 3');
  await expect(page.getByLabel('Loại')).toHaveValue('EXAM');
  await expect(page.getByLabel('Hạn (giờ Việt Nam)')).toHaveValue('2030-01-02T10:00');
  await expect(page.locator('#tabpanel')).toHaveCount(1);
});

test('đăng thông báo bị đứt rồi bấm lại: gửi cùng một mã nên không ra hai bản; sửa chữ thì là bản mới', async ({ page }) => {
  const { id } = await taught(page);
  const ids: string[] = [];
  await page.route(/\/api\/conversations\/[^/]+\/messages$/, (r) => {
    ids.push((r.request().postDataJSON() as { clientId: string }).clientId);
    return ids.length < 4 ? r.abort() : r.continue();
  });
  await page.goto(`/classes/${id}`);
  const box = page.getByLabel('Đăng thông báo cho cả lớp');
  const post = async (times: number) => {
    await page.getByRole('button', { name: 'Đăng thông báo' }).click();
    await expect.poll(() => ids.length).toBe(times);
    await expect(page.getByRole('button', { name: 'Đang đăng…' })).toHaveCount(0);
  };
  await box.fill('Bản một');
  await post(1);
  await post(2);
  expect(ids[1]).toBe(ids[0]);
  await box.fill('Bản hai');
  await post(3);
  expect(ids[2]).not.toBe(ids[0]);
  await post(4);
  expect(ids[3]).toBe(ids[2]);
  await expect(box).toHaveValue('');
  await box.fill('Bản hai');
  await post(5);
  expect(ids[4]).not.toBe(ids[3]);
});

test('trang lớp: tạo hạn, lưu nhóm, kết thúc và mở lại môn thì tiêu điểm không rơi về đầu trang', async ({ page }) => {
  const { id } = await taught(page);
  let status = 'ACTIVE';
  await page.route(/\/api\/sections\/[^/]+$/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...((await res.json()) as object), status, closingAt: new Date().toISOString() } });
  });
  await page.route(/\/sections\/[^/]+\/(close|reopen)$/, (r) => {
    status = r.request().url().endsWith('close') ? 'CLOSING' : 'ACTIVE';
    return r.fulfill({ json: {} });
  });
  await page.route(/\/groups\/random$/, (r) => r.fulfill({ json: { items: [{ name: 'Nhóm 1', userIds: [] }] } }));
  await page.route(/\/groups$/, (r) => r.fulfill({ json: { items: [] } }));
  await page.goto(`/classes/${id}?tab=deadlines`);
  await page.getByLabel('Tiêu đề').fill('Hạn thử tiêu điểm');
  await page.getByLabel('Hạn (giờ Việt Nam)').fill('2030-01-02T10:00');
  await page.getByRole('button', { name: 'Tạo hạn nộp' }).press('Enter');
  await expect(page.getByLabel('Tiêu đề')).toHaveValue('');
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'tạo hạn');

  await page.getByRole('tab', { name: 'Nhóm' }).click();
  await page.getByRole('button', { name: 'Chia ngẫu nhiên' }).press('Enter');
  await page.getByRole('button', { name: 'Lưu các nhóm' }).press('Enter');
  await expect(page.getByTestId('group-proposal')).toHaveCount(0);
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'lưu nhóm');

  await page.getByRole('button', { name: 'Kết thúc môn' }).press('Enter');
  await page.getByRole('dialog').getByRole('button', { name: 'Kết thúc môn' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Mở lại' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'kết thúc môn');
  await page.getByRole('button', { name: 'Mở lại' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Kết thúc môn' })).toBeVisible();
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'mở lại môn');
});
