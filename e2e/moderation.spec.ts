import { expect, test, type Locator } from '@playwright/test';
import { loginDemo } from './helpers';

test('báo cáo bài từ menu ⋯ → điều hành viên ẩn → bài biến mất khỏi bảng tin', async ({ browser }) => {
  const tag = `bao-cao-${Date.now()}`;
  const author = await browser.newContext();
  const authorPage = await author.newPage();
  await loginDemo(authorPage, 'sv1@demo.test');
  expect((await authorPage.request.post('/api/posts', { data: { topic: 'LIFE', body: `${tag} nội dung vi phạm` } })).ok()).toBeTruthy();

  const reporter = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const rp = await reporter.newPage();
  await loginDemo(rp, 'sv2@demo.test');
  await rp.goto('/');
  const post = rp.getByTestId('post').filter({ hasText: tag });
  await expect(post).toBeVisible();
  await post.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
  await rp.getByRole('menuitem', { name: 'Báo cáo' }).click();
  const dlg = rp.getByRole('dialog', { name: 'Báo cáo bài viết' });
  await dlg.getByLabel('Lý do báo cáo').fill('Nội dung rác');
  await dlg.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect(rp.getByTestId('safety-notice')).toContainText('Đã gửi báo cáo');

  const mod = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const mp = await mod.newPage();
  await loginDemo(mp, 'mod@demo.test');
  await mp.goto('/moderation');
  const item = mp.getByTestId('report').filter({ hasText: tag });
  await expect(item).toBeVisible();
  await expect(item).toContainText('Nội dung rác');
  await item.getByRole('button', { name: 'Ẩn', exact: true }).click();
  await expect(item).toHaveCount(0);

  await rp.reload();
  await expect(rp.getByTestId('post').first()).toBeVisible();
  await expect(rp.getByTestId('post').filter({ hasText: tag })).toHaveCount(0);
  await Promise.all([author.close(), reporter.close(), mod.close()]);
});

test('chặn từ hồ sơ, xem trong Cá nhân và bỏ chặn', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const sv2 = await (async () => {
    const ctx = await page.context().browser()!.newContext();
    const p = await ctx.newPage();
    await loginDemo(p, 'sv2@demo.test');
    const me = (await (await p.request.get('/api/me')).json()) as { id: string; name: string };
    await ctx.close();
    return me;
  })();
  await page.request.delete(`/api/blocks/${sv2.id}`); // dọn dư lần chạy trước
  await page.goto(`/u/${sv2.id}`);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Tùy chọn cho người dùng' }).click();
  await page.getByRole('menuitem', { name: /Chặn/ }).click();
  await expect(page.getByText('Bạn đã chặn người này.')).toBeVisible();
  await page.goto(`/u/${sv2.id}`);
  await expect(page.getByText('Không tìm thấy người dùng này.')).toBeVisible();

  await page.goto('/settings');
  const row = page.getByTestId('blocked-user').filter({ hasText: sv2.name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Bỏ chặn' }).click();
  await expect(page.getByTestId('blocked-user')).toHaveCount(0);
});

test('/admin có ba ô số liệu, nhật ký và danh sách chờ duyệt; sinh viên bị từ chối', async ({ page, browser }) => {
  await loginDemo(page, 'admin@demo.test');
  await page.goto('/admin');
  await expect(page.getByTestId('stat-weeklyActiveUsers')).toBeVisible();
  await expect(page.getByTestId('stat-sections')).toBeVisible();
  await expect(page.getByTestId('stat-pendingReports')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Nhật ký thao tác' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tài khoản chờ duyệt' })).toBeVisible();

  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await loginDemo(sp, 'sv1@demo.test');
  await sp.goto('/admin');
  await expect(sp.getByText('Chỉ quản trị viên mới được vào trang này.')).toBeVisible();
  await sp.goto('/moderation');
  await expect(sp.getByText('Chỉ điều hành viên hoặc quản trị viên')).toBeVisible();
  await ctx.close();
});

test('tài khoản PENDING mở trang chính → về /pending', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  await page.route('**/api/me', async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as object;
    await route.fulfill({ response: res, json: { ...body, status: 'PENDING' } });
  });
  await page.goto('/');
  await expect(page).toHaveURL(/\/pending$/);
  // Còn yêu cầu /api/me đang đi dở lúc hết bài thì không tính là lỗi.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('đang gõ ghi chú và mở "Hạn chế" mà hàng đợi tự làm mới, có thêm báo cáo hoặc bị lỗi: không mất chữ', async ({ page }) => {
  await loginDemo(page, 'mod@demo.test');
  const row = (id: string, reason: string) => ({
    id, createdAt: '2026-12-01T00:00:00Z', targetType: 'POST', targetId: 't', reason, status: 'OPEN', reporter: { id: id, name: 'An' },
    target: { summary: 'Bài bị báo cáo', authorId: 'y', authorName: 'Bình' }, resolvedAt: null, note: null,
  });
  let items: object[] | null = [row('r1', 'Nội dung rác')];
  await page.route('**/api/moderation/reports?status=OPEN*', (r) =>
    items ? r.fulfill({ json: { items, nextCursor: null } }) : r.fulfill({ status: 500, json: { message: 'lỗi thử' } }),
  );
  const refresh = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
  await page.goto('/moderation');
  const note = page.getByLabel(/^Ghi chú xử lý/);
  await note.fill('Đang gõ dở');
  await page.getByRole('button', { name: 'Hạn chế', exact: true }).click();
  await page.getByLabel('Trong').selectOption({ label: '7 ngày' });

  // Báo cáo mới về cùng bài đứng trước báo cáo cũ.
  items = [row('r2', 'Lừa đảo'), row('r1', 'Nội dung rác')];
  await refresh();
  const count = page.getByText('2 lượt báo cáo');
  await expect(count).toBeVisible();
  await expect(count).not.toHaveCSS('background-color', 'rgb(247, 148, 33)');
  await expect(note).toHaveValue('Đang gõ dở');
  await expect(page.getByLabel('Trong')).toHaveValue('168');

  items = null;
  await refresh();
  await expect(page.getByText('Không cập nhật được.', { exact: false })).toBeVisible();
  await expect(note).toHaveValue('Đang gõ dở');
  await expect(page.getByLabel('Trong')).toHaveValue('168');
});

test('bài Cộng đồng bị báo cáo: xem được ảnh kể cả sau khi ẩn; tác giả xóa rồi thì không bỏ ẩn được; Xóa trong menu "⋯"', async ({ page, browser, baseURL }) => {
  const tag = `Bài cộng đồng ${Date.now()}`;
  await loginDemo(page, 'sv1@demo.test');
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  const add = async (body: string) => {
    const up = await page.request.post('/api/uploads', { multipart: { file: { name: 'a.png', mimeType: 'image/png', buffer: PNG } } });
    const photoIds = [((await up.json()) as { id: string }).id];
    const res = await page.request.post('/api/community/posts', { data: { kind: 'STUDY_BUDDY', body, photoIds } });
    return ((await res.json()) as { id: string }).id;
  };
  const [id, second] = [await add(`${tag} một`), await add(`${tag} hai`)];
  const open = async (email: string) => {
    const p = await (await browser.newContext({ baseURL, viewport: { width: 375, height: 800 } })).newPage();
    await loginDemo(p, email);
    return p;
  };
  const reporter = await open('sv2@demo.test');
  await reporter.goto(`/community/${id}`);
  await reporter.getByRole('button', { name: 'Tùy chọn cho bài đăng' }).click();
  await expect(reporter.getByRole('menuitem', { name: 'Xóa' })).toHaveCount(0);
  await reporter.getByRole('menuitem', { name: 'Báo cáo' }).click();
  await reporter.getByRole('dialog', { name: 'Báo cáo bài đăng' }).getByLabel('Lý do báo cáo').fill('Ảnh xấu');
  await reporter.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect(reporter.getByTestId('safety-notice')).toContainText('Đã gửi báo cáo');

  const mod = await open('mod@demo.test');
  const seen = async (item: Locator) => {
    const img = item.getByRole('img', { name: 'Ảnh trong bài bị báo cáo' });
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  };
  await mod.goto('/moderation');
  const item = mod.getByTestId('report').filter({ hasText: tag });
  await seen(item);
  await item.getByRole('button', { name: 'Ẩn', exact: true }).click();
  await expect(item).toHaveCount(0);
  await mod.reload();
  await mod.getByRole('tab', { name: 'Đã xử lý' }).click();
  const done = mod.getByTestId('report-done').filter({ hasText: tag });
  await seen(done);

  expect((await page.request.delete(`/api/community/posts/${id}`)).ok()).toBeTruthy();
  await done.getByRole('button', { name: 'Bỏ ẩn' }).click();
  const confirm = mod.getByRole('dialog', { name: 'Bỏ ẩn nội dung?' });
  await confirm.getByRole('button', { name: 'Bỏ ẩn' }).click();
  await expect(confirm.getByRole('alert')).toHaveText('Tác giả đã xóa bài này nên không bỏ ẩn được.');

  await mod.goto(`/community/${second}`);
  await mod.getByRole('button', { name: 'Tùy chọn cho bài đăng' }).click();
  await mod.getByRole('menuitem', { name: 'Xóa' }).click();
  const remove = mod.getByRole('dialog', { name: 'Xóa bài đăng?' });
  const { name } = (await (await page.request.get('/api/me')).json()) as { name: string };
  await expect(remove).toContainText(
    `Đây là bài của ${name}. Bài sẽ biến mất với mọi người, kể cả người đăng. Việc này được ghi vào nhật ký.`,
  );
  await remove.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(mod).toHaveURL(/\/community\?kind=STUDY_BUDDY$/);
  expect((await page.request.get(`/api/community/posts/${second}`)).status()).toBe(404);
  await reporter.context().close();
  await mod.context().close();
});
