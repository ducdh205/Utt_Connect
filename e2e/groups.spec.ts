import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { loginDemo } from './helpers';

// Mỗi bài tự lập nhóm mang tên riêng nên chạy lại được trên cùng dữ liệu.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const unique = (text: string) => `${text} ${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function idOf(page: Page): Promise<string> {
  return ((await (await page.request.get('/api/me')).json()) as { id: string }).id;
}

async function call(page: Page, method: 'post' | 'delete' | 'patch', path: string, data?: object) {
  const res = await page.request[method](`/api${path}`, data ? { data } : {});
  expect(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as { id: string };
}

/** Lập nhóm qua API và cho những người trong `members` vào nhóm. */
async function makeGroup(leader: Page, input: object, members: Page[] = []): Promise<{ id: string; name: string }> {
  const name = unique('Nhóm e2e');
  const { id } = await call(leader, 'post', '/groups', { name, visibility: 'PUBLIC', ...input });
  for (const m of members) {
    await call(leader, 'post', `/groups/${id}/invites`, { userId: await idOf(m) });
    await call(m, 'post', `/groups/${id}/join`);
  }
  return { id, name };
}

const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Mục trong nhóm' }).getByRole('tab', { name });

const post = (page: Page, body: string) => page.getByTestId('post').filter({ hasText: body });

async function writePost(page: Page, body: string) {
  await page.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Tạo bài viết' });
  await dlg.getByLabel('Nội dung').fill(body);
  await dlg.getByRole('button', { name: 'Đăng', exact: true }).click();
  await expect(dlg).toBeHidden();
}

async function noSideScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

for (const width of [375, 1280]) {
  test.describe(`hội nhóm ${width}px`, () => {
    const opened: BrowserContext[] = [];
    async function openAs(browser: Browser, baseURL: string | undefined, email: string): Promise<Page> {
      const ctx = await browser.newContext({ baseURL, viewport: { width, height: 800 } });
      opened.push(ctx);
      const page = await ctx.newPage();
      await loginDemo(page, email);
      return page;
    }
    test.afterEach(async () => {
      await Promise.all(opened.splice(0).map((c) => c.close()));
    });

    test('lập nhóm riêng tư, xin vào, duyệt, đăng bài, bài lên bảng tin của trưởng nhóm', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv1@demo.test'),
        openAs(browser, baseURL, 'sv2@demo.test'),
      ]);
      const name = unique('Nhóm ôn thi');
      await leader.goto('/groups');
      await leader.getByRole('button', { name: 'Tạo nhóm' }).click();
      const form = leader.getByRole('dialog', { name: 'Tạo nhóm' });
      await form.getByLabel('Tên nhóm').fill(name);
      await form.getByRole('radio', { name: /Riêng tư/ }).check();
      await form.getByLabel('Giới thiệu nhóm').fill('Cùng ôn thi cuối kỳ.');
      await form.getByRole('button', { name: 'Tạo nhóm' }).click();
      await expect(leader).toHaveURL(/\/groups\/[0-9a-f-]{36}$/);
      await expect(leader.getByRole('heading', { level: 1, name })).toBeVisible();
      await writePost(leader, 'Bài chỉ người trong nhóm đọc được');
      await expect(post(leader, 'Bài chỉ người trong nhóm đọc được')).toBeVisible();

      await member.goto('/groups');
      await member.getByRole('searchbox', { name: 'Tìm hội nhóm' }).fill(name);
      await member.getByRole('link', { name: new RegExp(name) }).click();
      await expect(member.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(member.getByText('Vào nhóm để xem bài viết, ảnh và thành viên.')).toBeVisible();
      await expect(tab(member, 'Bài viết')).toHaveCount(0);
      await member.getByRole('button', { name: 'Xin vào nhóm' }).click();
      await expect(member.getByRole('button', { name: 'Hủy yêu cầu' })).toBeVisible();
      await expect(member.getByTestId('post')).toHaveCount(0);

      await leader.reload();
      await tab(leader, 'Quản lý').click();
      const request = leader.getByRole('list', { name: 'Yêu cầu vào nhóm' }).getByRole('listitem');
      await expect(request).toHaveCount(1);
      await request.getByRole('button', { name: /^Duyệt/ }).click();
      await expect(request).toHaveCount(0);

      await member.reload();
      await expect(post(member, 'Bài chỉ người trong nhóm đọc được')).toBeVisible();
      const body = unique('Chào cả nhóm');
      await writePost(member, body);
      await expect(post(member, body)).toBeVisible();
      await noSideScroll(member);

      await leader.goto('/');
      await expect(post(leader, body).getByRole('link', { name })).toBeVisible();
    });

    test('duyệt bài: người đăng thấy "Đang chờ duyệt", trưởng nhóm duyệt rồi ghim', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv3@demo.test'),
        openAs(browser, baseURL, 'sv4@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { approvePosts: true }, [member]);
      const body = unique('Bài cần duyệt');
      await member.goto(`/groups/${id}`);
      await writePost(member, body);
      await expect(post(member, body).getByText('Đang chờ duyệt')).toBeVisible();
      await expect(post(member, body).getByRole('button', { name: 'Bình luận' })).toHaveCount(0);

      await leader.goto(`/groups/${id}`);
      await leader.getByRole('button', { name: '1 việc chờ duyệt' }).click();
      await expect(tab(leader, 'Quản lý')).toBeInViewport({ ratio: 0.9 });
      await post(leader, body).getByRole('button', { name: 'Duyệt bài' }).click();
      await expect(post(leader, body)).toHaveCount(0);
      await tab(leader, 'Bài viết').click();
      await expect(post(leader, body)).toBeVisible();
      await post(leader, body).getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
      await leader.getByRole('menuitem', { name: 'Ghim bài' }).click();
      await expect(post(leader, body)).toHaveCount(1);
      await expect(post(leader, body).getByText('Đã ghim')).toBeVisible();

      await member.reload();
      await expect(post(member, body).getByText('Đã ghim')).toBeVisible();
      await expect(post(member, body).getByText('Đang chờ duyệt')).toHaveCount(0);
      await expect(post(member, body).getByRole('button', { name: 'Bình luận', exact: true })).toBeVisible();
    });

    test('trưởng nhóm phải chuyển quyền trước khi rời', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv5@demo.test'),
        openAs(browser, baseURL, 'sv6@demo.test'),
      ]);
      const { id, name } = await makeGroup(leader, {}, [member]);
      const memberName = ((await (await member.request.get('/api/me')).json()) as { name: string }).name;
      const menu = leader.getByRole('button', { name: 'Tùy chọn cho hội nhóm' });

      await leader.goto(`/groups/${id}`);
      await menu.click();
      await leader.getByRole('menuitem', { name: 'Rời nhóm' }).click();
      const warn = leader.getByRole('dialog', { name: 'Bạn đang là trưởng nhóm' });
      await expect(warn).toContainText('chuyển quyền');
      await warn.getByRole('button', { name: 'Chọn trưởng nhóm mới' }).click();

      const row = leader.getByTestId('group-member').filter({ hasText: memberName });
      await row.getByRole('button', { name: /^Tùy chọn cho/ }).click();
      await leader.getByRole('menuitem', { name: 'Chuyển quyền trưởng nhóm' }).click();
      await leader.getByRole('dialog', { name: /Chuyển quyền/ }).getByRole('button', { name: 'Chuyển quyền' }).click();
      await expect(row).toContainText('Trưởng nhóm');

      await menu.click();
      await leader.getByRole('menuitem', { name: 'Rời nhóm' }).click();
      await leader.getByRole('dialog', { name: 'Rời nhóm này?' }).getByRole('button', { name: 'Rời nhóm' }).click();
      await expect(leader.getByRole('button', { name: 'Vào nhóm' })).toBeVisible();
      await leader.goto('/groups?tab=mine');
      await expect(leader.getByRole('heading', { level: 1, name: 'Hội nhóm' })).toBeVisible();
      await expect(leader.getByText(name)).toHaveCount(0);
    });

    test('giải tán: cảnh báo mất gì, phải gõ đúng tên, xong thì link cũ không còn', async ({ browser, baseURL }) => {
      const leader = await openAs(browser, baseURL, 'sv7@demo.test');
      const { id, name } = await makeGroup(leader, {});
      await leader.goto(`/groups/${id}?tab=manage`);
      await leader.getByRole('main').getByRole('button', { name: 'Giải tán nhóm' }).click();
      const dlg = leader.getByRole('dialog', { name: 'Giải tán nhóm?' });
      await expect(dlg).toContainText('bài viết, bình luận, ảnh');
      await expect(dlg).toContainText('không lấy lại được');
      const confirm = dlg.getByRole('button', { name: 'Giải tán nhóm' });
      await expect(confirm).toBeDisabled();
      await dlg.getByLabel('Gõ lại tên nhóm').fill(name.slice(0, -1));
      await expect(confirm).toBeDisabled();
      await dlg.getByLabel('Gõ lại tên nhóm').fill(name);
      await confirm.click();
      await expect(leader).toHaveURL(/\/groups(\?|$)/);
      await leader.goto(`/groups/${id}`);
      await expect(leader.getByText('Không tìm thấy nhóm này.')).toBeVisible();
    });

    test('sửa nhóm: đổi tên, ảnh bìa; nhóm riêng tư không chọn lại công khai được', async ({ browser, baseURL }) => {
      const leader = await openAs(browser, baseURL, 'sv8@demo.test');
      const { id } = await makeGroup(leader, { visibility: 'PRIVATE' });
      await leader.goto(`/groups/${id}`);
      await leader.getByTestId('cover-input').setInputFiles({ name: 'bia.png', mimeType: 'image/png', buffer: PNG });
      await expect(leader.getByRole('img', { name: 'Ảnh bìa' })).toBeVisible();
      await tab(leader, 'Quản lý').click();
      await leader.getByRole('button', { name: 'Sửa thông tin nhóm' }).click();
      const form = leader.getByRole('dialog', { name: 'Sửa thông tin nhóm' });
      await expect(form.getByRole('radio', { name: /Công khai/ })).toBeDisabled();
      const renamed = unique('Tên mới');
      await form.getByLabel('Tên nhóm').fill(renamed);
      await form.getByLabel('Nội quy nhóm').fill('Không quảng cáo.');
      await form.getByRole('checkbox', { name: /Duyệt bài/ }).check();
      await form.getByRole('button', { name: 'Lưu' }).click();
      await expect(leader.getByRole('heading', { level: 1, name: renamed })).toBeVisible();
      await tab(leader, 'Giới thiệu').click();
      await expect(leader.getByText('Không quảng cáo.')).toBeVisible();
    });

    test('phong phó nhóm, phó nhóm cấm rồi bỏ cấm một thành viên', async ({ browser, baseURL }) => {
      const [leader, deputy, member] = await Promise.all([
        openAs(browser, baseURL, 'sv14@demo.test'),
        openAs(browser, baseURL, 'sv15@demo.test'),
        openAs(browser, baseURL, 'sv16@demo.test'),
      ]);
      const nameOf = async (p: Page) => ((await (await p.request.get('/api/me')).json()) as { name: string }).name;
      const { id } = await makeGroup(leader, {}, [deputy, member]);
      await leader.goto(`/groups/${id}?tab=members`);
      const row = leader.getByTestId('group-member').filter({ hasText: await nameOf(deputy) });
      await row.getByRole('button', { name: /^Tùy chọn cho/ }).click();
      await leader.getByRole('menuitem', { name: 'Phong phó nhóm' }).click();
      await expect(row).toContainText('Phó nhóm');

      const target = await nameOf(member);
      await deputy.goto(`/groups/${id}?tab=members`);
      const bad = deputy.getByTestId('group-member').filter({ hasText: target });
      await bad.getByRole('button', { name: /^Tùy chọn cho/ }).click();
      await expect(deputy.getByRole('menuitem', { name: 'Phong phó nhóm' })).toHaveCount(0);
      await deputy.getByRole('menuitem', { name: 'Cấm vào nhóm' }).click();
      await deputy.getByRole('dialog', { name: `Cấm ${target}?` }).getByRole('button', { name: 'Cấm' }).click();
      await expect(bad).toHaveCount(0);

      await member.goto(`/groups/${id}`);
      await expect(member.getByText('Bạn đã bị cấm vào nhóm này.')).toBeVisible();
      await expect(member.getByRole('button', { name: 'Vào nhóm' })).toHaveCount(0);

      await tab(deputy, 'Quản lý').click();
      await expect(deputy.getByRole('button', { name: 'Giải tán nhóm' })).toHaveCount(0);
      await deputy.getByRole('button', { name: `Bỏ cấm ${target}` }).click();
      await expect(deputy.getByText('Chưa cấm ai.')).toBeVisible();
      await member.reload();
      await expect(member.getByRole('button', { name: 'Vào nhóm' })).toBeVisible();
    });

    test('mời vào nhóm ẩn; người ngoài mở link không thấy gì', async ({ browser, baseURL }) => {
      const [leader, guest, stranger] = await Promise.all([
        openAs(browser, baseURL, 'sv9@demo.test'),
        openAs(browser, baseURL, 'sv10@demo.test'),
        openAs(browser, baseURL, 'sv11@demo.test'),
      ]);
      const guestName = ((await (await guest.request.get('/api/me')).json()) as { name: string }).name;
      const { id, name } = await makeGroup(leader, { visibility: 'SECRET' });
      await leader.goto(`/groups/${id}`);
      await leader.getByRole('button', { name: 'Mời bạn bè' }).click();
      const dlg = leader.getByRole('dialog', { name: 'Mời vào nhóm' });
      await dlg.getByRole('searchbox', { name: 'Tìm người để mời' }).fill(guestName);
      await dlg.getByRole('button', { name: `Mời ${guestName}` }).first().click();
      await expect(dlg.getByText('Đã mời').first()).toBeVisible();

      await stranger.goto(`/groups/${id}`);
      await expect(stranger.getByText('Không tìm thấy nhóm này.')).toBeVisible();
      await expect(stranger.getByText(name)).toHaveCount(0);

      await call(leader, 'post', `/groups/${id}/invites`, { userId: await idOf(guest) });
      await guest.goto('/groups?tab=mine');
      await guest.getByRole('list', { name: 'Lời mời' }).getByRole('link', { name: new RegExp(name) }).click();
      await guest.getByRole('button', { name: 'Vào nhóm' }).click();
      await expect(tab(guest, 'Bài viết')).toHaveAttribute('aria-selected', 'true');
      await expect(guest.getByRole('button', { name: 'Đăng bài', exact: true })).toBeVisible();
    });

    test('người ngoài đọc được bài nhóm công khai nhưng không có nút bình luận; tìm kiếm thấy nhóm', async ({ browser, baseURL }) => {
      const [leader, reader] = await Promise.all([
        openAs(browser, baseURL, 'sv12@demo.test'),
        openAs(browser, baseURL, 'sv13@demo.test'),
      ]);
      const { id, name } = await makeGroup(leader, {});
      const body = unique('Bài công khai');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      await reader.goto(`/search?q=${encodeURIComponent(name)}&tab=groups`);
      await reader.getByTestId('search-groups').getByRole('link', { name: new RegExp(name) }).click();
      await expect(post(reader, body)).toBeVisible();
      await expect(post(reader, body).getByRole('button', { name: 'Bình luận', exact: true })).toHaveCount(0);
      await expect(reader.getByRole('button', { name: 'Đăng bài', exact: true })).toHaveCount(0);
      await reader.getByRole('button', { name: 'Vào nhóm' }).click();
      await expect(post(reader, body).getByRole('button', { name: 'Bình luận', exact: true })).toBeVisible();
      await noSideScroll(reader);
    });
  });
}
