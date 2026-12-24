import { expect, test } from '@playwright/test';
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

test('người khác đã xử lý báo cáo: thẻ đi, số chờ giảm, câu báo vẫn đọc được', async ({ page }) => {
  await loginDemo(page, 'mod@demo.test');
  const row = (n: number) => ({
    id: `r${n}`, createdAt: '2026-12-01T00:00:00Z', targetType: 'POST', targetId: `t${n}`, reason: 'Rác', status: 'OPEN', reporter: { id: 'x', name: 'An' },
    target: { summary: `Bài số ${n}`, authorId: 'y', authorName: 'Bình' }, resolvedAt: null, note: null,
  });
  let items = [1, 2, 3, 4].map(row);
  await page.route('**/api/moderation/reports?status=OPEN*', (r) => r.fulfill({ json: { items, nextCursor: null } }));
  await page.route('**/api/moderation/reports/*/dismiss', (r) => {
    items = items.slice(0, 3);
    return r.fulfill({ status: 409, json: { code: 'CONFLICT', message: 'Báo cáo này đã được xử lý.' } });
  });
  await page.goto('/moderation');
  await expect(page.getByRole('tab', { name: 'Đang chờ (4)' })).toBeVisible();
  await page.getByTestId('report').last().getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(page.getByRole('tab', { name: 'Đang chờ (3)' })).toBeVisible();
  await expect(page.getByTestId('report')).toHaveCount(3);
  await expect(page.getByText('Báo cáo này đã được xử lý.')).toBeInViewport({ ratio: 1 });
});

test('nhật ký quản trị: việc của hội nhóm hiện bằng tiếng Việt, không hiện mã', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  const row = (action: string, meta: object | null) => ({
    id: action, action, meta, createdAt: '2026-12-01T00:00:00Z', actor: { id: 'x', name: 'An' }, targetType: 'SocialGroup', targetId: 'g',
  });
  await page.route('**/api/admin/audit?*', (r) =>
    r.fulfill({ json: { items: [row('group.disband', { name: 'Hội leo núi' }), row('group.hide', null), row('group.unhide', null)], nextCursor: null } }),
  );
  await page.goto('/admin');
  await expect(page.getByTestId('audit-row')).toHaveText([/^Giải tán nhóm Hội leo núi/, /^Ẩn hội nhóm/, /^Bỏ ẩn hội nhóm/]);
});

test('duyệt tài khoản: xong thì nhật ký có dòng mới; người khác đã duyệt trước thì dòng đi, câu báo còn', async ({ page }) => {
  await loginDemo(page, 'admin@demo.test');
  let users = ['An', 'Bình'].map((name) => ({ id: name, name, email: `${name}@demo.test`, createdAt: '2026-12-01T00:00:00Z' }));
  let logs: object[] = [];
  await page.route('**/api/admin/pending-users*', (r) => r.fulfill({ json: { items: users, nextCursor: null } }));
  await page.route('**/api/admin/audit?*', (r) => r.fulfill({ json: { items: logs, nextCursor: null } }));
  await page.route('**/api/admin/users/*/approve', (r) => {
    const last = users.length === 1;
    logs = [...logs, { id: `l${users.length}`, action: 'user.approve', meta: null, createdAt: '2026-12-01T00:00:00Z', actor: { id: 'x', name: 'An' }, targetType: 'User', targetId: 'u' }];
    users = users.slice(1);
    return last ? r.fulfill({ status: 409, json: { code: 'CONFLICT', message: 'Tài khoản này đã được duyệt.' } }) : r.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await expect(page.getByTestId('pending-user')).toHaveCount(2);
  await page.getByRole('button', { name: 'Duyệt An' }).click();
  await expect(page.getByTestId('pending-user')).toHaveCount(1);
  await expect(page.getByTestId('audit-row')).toHaveCount(1);
  await page.getByRole('button', { name: 'Duyệt Bình' }).click();
  await expect(page.getByTestId('pending-user')).toHaveCount(0);
  await expect(page.getByText('Tài khoản này đã được duyệt.')).toBeVisible();
  await expect(page.getByTestId('audit-row')).toHaveCount(2);
});
