import { expect, test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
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
  await page.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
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
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv7@demo.test'),
        openAs(browser, baseURL, 'sv8@demo.test'),
      ]);
      const { id, name } = await makeGroup(leader, {}, [member]);
      await leader.goto(`/groups/${id}?tab=manage`);
      await leader.getByRole('main').getByRole('button', { name: 'Giải tán nhóm' }).click();
      const dlg = leader.getByRole('dialog', { name: 'Giải tán nhóm?' });
      await expect(dlg).toContainText('bài viết, bình luận, ảnh');
      await expect(dlg).toContainText('chuyển quyền trưởng nhóm cho người khác rồi rời nhóm');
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
      await expect(guest.getByRole('button', { name: /bạn đang nghĩ gì/i })).toBeVisible();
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
      await expect(reader.getByRole('button', { name: /bạn đang nghĩ gì/i })).toHaveCount(0);
      await reader.getByRole('button', { name: 'Vào nhóm' }).click();
      await expect(post(reader, body).getByRole('button', { name: 'Bình luận', exact: true })).toBeVisible();
      await noSideScroll(reader);
    });

    test('từ chối bài phải hỏi lại; bài người khác vừa xử lý thì báo ngay tại thẻ', async ({ browser, baseURL }) => {
      const [leader, deputy, member] = await Promise.all([
        openAs(browser, baseURL, 'sv1@demo.test'),
        openAs(browser, baseURL, 'sv2@demo.test'),
        openAs(browser, baseURL, 'sv3@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { approvePosts: true }, [deputy, member]);
      await call(leader, 'patch', `/groups/${id}/members/${await idOf(deputy)}`, { role: 'DEPUTY' });
      const bodies = ['Bài bị từ chối', 'Bài được duyệt trước', 'Bài bị gỡ trước'].map(unique);
      const ids: string[] = [];
      for (const body of bodies)
        ids.push((await call(member, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body })).id);
      const [refused, approved, gone] = bodies.map((b) => post(leader, b));

      await leader.goto(`/groups/${id}?tab=manage`);
      await refused.getByRole('button', { name: 'Từ chối' }).click();
      const ask = leader.getByRole('dialog', { name: 'Từ chối bài này?' });
      await expect(ask).toContainText('sẽ bị xóa');
      await expect(ask).toContainText('được báo');
      await ask.getByRole('button', { name: 'Hủy' }).click();
      await expect(refused.getByRole('button', { name: 'Từ chối' })).toBeVisible();
      await refused.getByRole('button', { name: 'Từ chối' }).click();
      await ask.getByRole('button', { name: 'Từ chối bài' }).click();
      await expect(refused).toHaveCount(0);

      await call(deputy, 'post', `/groups/${id}/posts/${ids[1]}/approve`, { topic: 'STUDY', body: bodies[1] });
      await call(deputy, 'post', `/groups/${id}/posts/${ids[2]}/reject`, { topic: 'STUDY', body: bodies[2] });
      await approved.getByRole('button', { name: 'Duyệt bài' }).click();
      await expect(approved.getByRole('alert')).toContainText('Người khác vừa duyệt bài này');
      await expect(approved.getByRole('button', { name: 'Duyệt bài' })).toHaveCount(0);
      await expect(approved.getByText('Đang chờ duyệt')).toHaveCount(0);
      await gone.getByRole('button', { name: 'Từ chối' }).click();
      await ask.getByRole('button', { name: 'Từ chối bài' }).click();
      await expect(leader.getByRole('status').filter({ hasText: 'đã bị từ chối hoặc bị xóa' })).toBeVisible();
      await expect(gone).toHaveCount(0);
      await expect(leader.getByText('Không có bài nào đang chờ.')).toBeVisible();
      await expect(leader.getByRole('button', { name: /việc chờ duyệt/ })).toHaveCount(0);
    });

    test('sửa bài đã lên: bản sửa chờ duyệt, bài cũ vẫn hiện; duyệt đúng bản đang nhìn, từ chối thì chỉ bỏ bản sửa', async ({ browser, baseURL }) => {
      const [leader, deputy, member, reader] = await Promise.all([
        openAs(browser, baseURL, 'sv17@demo.test'),
        openAs(browser, baseURL, 'sv18@demo.test'),
        openAs(browser, baseURL, 'sv19@demo.test'),
        openAs(browser, baseURL, 'sv20@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { approvePosts: true }, [deputy, member]);
      await call(leader, 'patch', `/groups/${id}/members/${await idOf(deputy)}`, { role: 'DEPUTY' });
      const [old, one, two, three] = ['Bản cũ', 'Bản sửa một', 'Bản sửa hai', 'Bản sửa ba'].map(unique);
      const { id: postId } = await call(member, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body: old });
      await call(leader, 'post', `/groups/${id}/posts/${postId}/approve`, { topic: 'STUDY', body: old });
      const dlg = member.getByRole('dialog', { name: 'Sửa bài viết' });
      const openEdit = async (body: string) => {
        const card = post(member, body).first();
        await card.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
        await member.getByRole('menuitem', { name: 'Sửa bài viết' }).click();
      };

      // Từ bảng tin, tìm kiếm và trang nhóm đều báo trước.
      for (const url of ['/', `/search?q=${encodeURIComponent(old)}&tab=posts`, `/groups/${id}`]) {
        await member.goto(url);
        await openEdit(old);
        await expect(dlg).toContainText('Trong lúc chờ, mọi người vẫn thấy bài cũ.');
        await expect(dlg.getByRole('button', { name: 'Lưu', exact: true })).toHaveCount(0);
        if (!url.startsWith('/groups')) await dlg.getByRole('button', { name: 'Đóng' }).click();
      }
      await dlg.getByLabel('Nội dung').fill(one);
      await dlg.getByRole('button', { name: 'Gửi duyệt' }).click();
      await expect(dlg).toBeHidden();
      await expect(post(member, old)).toHaveCount(1);
      await expect(post(member, old).getByText('Bản sửa đang chờ duyệt')).toBeVisible();
      await expect(post(member, old).getByRole('button', { name: 'Bình luận', exact: true })).toBeVisible();
      await openEdit(old);
      await expect(dlg.getByLabel('Nội dung')).toHaveValue(one);
      await dlg.getByRole('button', { name: 'Đóng' }).click();
      await reader.goto(`/groups/${id}`);
      await expect(post(reader, old)).toBeVisible();
      await expect(reader.getByText('Bản sửa', { exact: false })).toHaveCount(0);

      // Trưởng nhóm: thẻ bản sửa không làm bài đang đăng đổi nội dung.
      await leader.goto(`/groups/${id}`);
      await expect(post(leader, old)).toBeVisible();
      await leader.getByRole('button', { name: '1 việc chờ duyệt' }).click();
      const card = leader.getByTestId('post');
      await expect(card).toHaveCount(1);
      await expect(card.getByText('Bản sửa', { exact: true })).toBeVisible();
      await expect(card.getByText(one)).toBeVisible();
      await expect(card.getByText(old)).toBeHidden();
      const approve = card.getByRole('button', { name: 'Duyệt bản sửa' });
      expect((await approve.boundingBox())!.height, 'chữ trên nút nằm trên một dòng').toBeLessThanOrEqual(44);
      await card.getByText('Xem bản đang đăng').click();
      await expect(card.getByText(old)).toBeVisible();
      await noSideScroll(leader);

      // Tác giả sửa tiếp trong lúc trưởng nhóm đang xem: không duyệt nhầm bản chưa xem.
      await call(member, 'patch', `/posts/${postId}`, { topic: 'STUDY', body: two });
      await card.getByRole('button', { name: 'Duyệt bản sửa' }).click();
      await expect(card.getByRole('alert')).toContainText('Bài vừa được sửa, hãy xem lại bản mới');
      await expect(card.getByText(two)).toBeVisible();
      await tab(leader, 'Bài viết').click();
      await expect(post(leader, old)).toBeVisible();
      await expect(leader.getByText(two)).toHaveCount(0);
      await tab(leader, 'Quản lý').click();
      await card.getByRole('button', { name: 'Duyệt bản sửa' }).click();
      await expect(card).toHaveCount(0);
      await reader.reload();
      await expect(post(reader, two).getByText('Đã chỉnh sửa')).toBeVisible();

      await call(member, 'patch', `/posts/${postId}`, { topic: 'STUDY', body: `${three}${'\nthêm một dòng'.repeat(8)}` });
      await leader.reload();
      await expect(card.getByRole('button', { name: 'Xem thêm' })).toBeVisible();
      await call(member, 'patch', `/posts/${postId}`, { topic: 'STUDY', body: three });
      await approve.click();
      await expect(card.getByRole('alert')).toContainText('Bài vừa được sửa');
      await expect(card.getByRole('button', { name: 'Xem thêm' })).toHaveCount(0);
      await card.getByRole('button', { name: 'Từ chối' }).click();
      const ask = leader.getByRole('dialog', { name: 'Từ chối bản sửa này?' });
      await expect(ask).toContainText('Bài đang đăng và bình luận vẫn giữ nguyên, chỉ bản sửa bị bỏ.');
      await ask.getByRole('button', { name: 'Từ chối bản sửa' }).click();
      await expect(card).toHaveCount(0);
      await member.goto(`/groups/${id}`);
      await expect(post(member, two)).toBeVisible();
      await expect(member.getByText('Bản sửa đang chờ duyệt')).toHaveCount(0);

      // Phó nhóm vừa duyệt trước: báo ngay tại thẻ.
      await call(member, 'patch', `/posts/${postId}`, { topic: 'STUDY', body: three });
      await leader.reload();
      await expect(card.getByText(three)).toBeVisible();
      await call(deputy, 'post', `/groups/${id}/posts/${postId}/approve`, { topic: 'STUDY', body: three });
      await card.getByRole('button', { name: 'Duyệt bản sửa' }).click();
      await expect(card.getByRole('alert')).toContainText('Người khác vừa duyệt bản sửa này.');
      await expect(card.getByRole('button', { name: 'Duyệt bản sửa' })).toHaveCount(0);
    });

    test('lỗi hiện ngay tại thẻ bài và mất khi thao tác lại; ghim chỉ có trong trang nhóm', async ({ browser, baseURL }) => {
      const leader = await openAs(browser, baseURL, 'sv4@demo.test');
      const { id } = await makeGroup(leader, {});
      const bodies = [1, 2, 3, 4].map((n) => unique(`Bài số ${n}`));
      const ids: string[] = [];
      for (const body of bodies)
        ids.push((await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body })).id);
      for (const p of ids.slice(0, 3)) await call(leader, 'post', `/groups/${id}/posts/${p}/pin`);
      const last = post(leader, bodies[3]);

      await leader.goto(`/groups/${id}`);
      await last.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
      await leader.getByRole('menuitem', { name: 'Ghim bài' }).click();
      await expect(last.getByRole('alert')).toContainText('ghim tối đa 3 bài');
      await expect(last.getByRole('alert')).toBeInViewport();
      await last.getByRole('button', { name: 'Thích', exact: true }).click();
      await expect(last.getByTestId('like-count')).toHaveText('1');
      await expect(leader.getByTestId('post').getByRole('alert')).toHaveCount(0);

      for (const url of ['/', `/search?q=${encodeURIComponent(bodies[3])}&tab=posts`, `/?post=${ids[3]}`]) {
        await leader.goto(url);
        const card = last.first();
        await card.getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
        await expect(leader.getByRole('menuitem', { name: 'Xóa' })).toBeVisible();
        await expect(leader.getByRole('menuitem', { name: 'Ghim bài' })).toHaveCount(0);
        await leader.keyboard.press('Escape');
        await leader.route('**/api/posts/*/react', (r) => r.abort());
        await card.getByRole('button', { name: 'Bỏ thích' }).click();
        await expect(card.getByRole('alert')).toContainText('Không kết nối được máy chủ');
        await leader.unroute('**/api/posts/*/react');
      }
    });

    test('cấm người đang xin vào ngay ở thẻ Quản lý; ba nút vừa màn hình khi tên dài', async ({ browser, baseURL }) => {
      const [leader, asker] = await Promise.all([
        openAs(browser, baseURL, 'sv5@demo.test'),
        openAs(browser, baseURL, 'sv6@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { visibility: 'PRIVATE' });
      await call(asker, 'post', `/groups/${id}/join`);
      const long = 'Nguyễn Hoàng Phương Uyên Thảo Nguyên Công Tằng Tôn Nữ';
      await leader.route('**/members?status=REQUESTED*', async (r) => {
        const res = await r.fetch();
        const json = (await res.json()) as { items: { user: { name: string } }[] };
        for (const m of json.items) m.user.name = long;
        await r.fulfill({ response: res, json });
      });
      await leader.goto(`/groups/${id}?tab=manage`);
      const row = leader.getByRole('list', { name: 'Yêu cầu vào nhóm' }).getByRole('listitem');
      for (const name of [`Duyệt ${long}`, `Từ chối ${long}`, `Cấm ${long}`]) {
        const box = (await row.getByRole('button', { name, exact: true }).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await noSideScroll(leader);
      await row.getByRole('button', { name: `Cấm ${long}` }).click();
      const ask = leader.getByRole('dialog', { name: `Cấm ${long}?` });
      await expect(ask).toContainText('bỏ cấm ở thẻ Quản lý');
      await expect(ask).not.toContainText('đưa ra khỏi nhóm');
      await ask.getByRole('button', { name: 'Cấm', exact: true }).click();
      await expect(row).toHaveCount(0);
      await expect(leader.getByRole('list', { name: 'Người bị cấm' }).getByRole('listitem')).toHaveCount(1);
      await asker.goto(`/groups/${id}`);
      await expect(asker.getByText('Bạn đã bị cấm vào nhóm này.')).toBeVisible();
      await expect(asker.getByText('Vào nhóm để', { exact: false })).toHaveCount(0);
    });

    test('trưởng nhóm một mình rời nhóm thì được dẫn tới giải tán; tên cũ có hai dấu cách vẫn gõ khớp', async ({ browser, baseURL }) => {
      const leader = await openAs(browser, baseURL, 'sv7@demo.test');
      const { id, name } = await makeGroup(leader, {});
      // Tên lưu từ trước khi có việc gộp khoảng trắng.
      await leader.route(`**/api/groups/${id}`, async (r) => {
        if (r.request().method() !== 'GET') return r.continue();
        const res = await r.fetch();
        await r.fulfill({ response: res, json: { ...((await res.json()) as object), name: name.replace(' ', '  ') } });
      });
      await leader.goto(`/groups/${id}`);
      await leader.getByRole('button', { name: 'Tùy chọn cho hội nhóm' }).click();
      await leader.getByRole('menuitem', { name: 'Rời nhóm' }).click();
      const warn = leader.getByRole('dialog', { name: 'Bạn đang là trưởng nhóm' });
      await expect(warn.getByRole('button', { name: 'Chọn trưởng nhóm mới' })).toHaveCount(0);
      await warn.getByRole('button', { name: 'Giải tán nhóm' }).click();
      await expect(warn).toBeHidden();

      const dlg = leader.getByRole('dialog', { name: 'Giải tán nhóm?' });
      const typed = dlg.getByLabel('Gõ lại tên nhóm');
      const confirm = dlg.getByRole('button', { name: 'Giải tán nhóm' });
      await expect(dlg).toContainText('không lấy lại được');
      await expect(dlg).not.toContainText('chuyển quyền');
      await expect(dlg.getByText('Chưa khớp tên nhóm.')).toHaveCount(0);
      await typed.fill(name.slice(0, -1));
      await expect(dlg.getByText('Chưa khớp tên nhóm.')).toBeVisible();
      await expect(confirm).toBeDisabled();
      await typed.fill(name);
      await expect(dlg.getByText('Chưa khớp tên nhóm.')).toHaveCount(0);
      await confirm.click();
      await expect(leader).toHaveURL(/\/groups(\?|$)/);
    });

    test('chữ đúng hoàn cảnh: nhóm trống, mời ra khỏi nhóm ẩn, soạn bài phải chờ duyệt', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv8@demo.test'),
        openAs(browser, baseURL, 'sv9@demo.test'),
      ]);
      const { id, name } = await makeGroup(leader, { visibility: 'SECRET', approvePosts: true }, [member]);
      const composer = (page: Page) => page.getByRole('dialog', { name: 'Tạo bài viết' });
      await member.goto(`/groups/${id}`);
      await expect(member.getByText(/^Chưa có bài viết/)).toBeVisible();
      await expect(member.getByText('Chưa có bài viết nào khác.')).toHaveCount(0);
      await member.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
      await expect(composer(member)).toContainText(`Đăng vào nhóm ${name}`);
      await expect(composer(member)).toContainText('duyệt');
      await noSideScroll(member);

      await leader.goto(`/groups/${id}`);
      await leader.getByRole('button', { name: /bạn đang nghĩ gì/i }).click();
      await expect(composer(leader)).toContainText(`Đăng vào nhóm ${name}`);
      await expect(composer(leader)).not.toContainText('duyệt');
      await composer(leader).getByRole('button', { name: 'Đóng' }).click();
      await tab(leader, 'Thành viên').click();
      await leader.getByRole('button', { name: /^Tùy chọn cho thành viên/ }).click();
      await leader.getByRole('menuitem', { name: 'Mời ra khỏi nhóm' }).click();
      const ask = leader.getByRole('dialog', { name: /^Mời .* ra khỏi nhóm\?$/ });
      await expect(ask).toContainText('chỉ vào lại được khi có người mời');
      await expect(ask).not.toContainText('xin vào lại');
    });

    test('người không bình luận được mở bình luận: không để khung trống, nói cần vào nhóm', async ({ browser, baseURL }) => {
      const [leader, reader] = await Promise.all([
        openAs(browser, baseURL, 'sv12@demo.test'),
        openAs(browser, baseURL, 'sv13@demo.test'),
      ]);
      const { id } = await makeGroup(leader, {});
      const body = unique('Bài chưa ai bình luận');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      const card = post(reader, body);
      await reader.goto(`/groups/${id}`);
      await card.getByRole('button', { name: '0 bình luận' }).click();
      await expect(card.getByText('Chưa có bình luận nào.')).toBeVisible();
      await expect(card.getByText('Vào nhóm để bình luận.')).toBeVisible();

      await call(leader, 'post', `/groups/${id}/members/${await idOf(reader)}/ban`);
      await reader.reload();
      await card.getByRole('button', { name: '0 bình luận' }).click();
      await expect(card.getByText('Chưa có bình luận nào.')).toBeVisible();
      await expect(reader.getByText('Vào nhóm để', { exact: false })).toHaveCount(0);
    });

    test('trang cũ: không đuổi nhầm người vừa được duyệt, không tự rời nhóm khi bấm Hủy yêu cầu', async ({ browser, baseURL }) => {
      const [leader, asker, banned] = await Promise.all([
        openAs(browser, baseURL, 'sv21@demo.test'),
        openAs(browser, baseURL, 'sv22@demo.test'),
        openAs(browser, baseURL, 'sv23@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { visibility: 'PRIVATE' });
      const names: string[] = [];
      for (const p of [asker, banned]) {
        await call(p, 'post', `/groups/${id}/join`);
        names.push(((await (await p.request.get('/api/me')).json()) as { name: string }).name);
      }
      const statusOf = async (p: Page) => ((await (await p.request.get(`/api/groups/${id}`)).json()) as { myStatus: string }).myStatus;
      await asker.goto(`/groups/${id}`);
      await expect(asker.getByRole('button', { name: 'Hủy yêu cầu' })).toBeVisible();
      await expect(asker.getByText('Yêu cầu của bạn đang chờ trưởng hoặc phó nhóm duyệt.')).toBeVisible();
      await leader.goto(`/groups/${id}?tab=manage`);
      const refuse = (name: string) => leader.getByRole('button', { name: `Từ chối ${name}`, exact: true });
      await expect(refuse(names[1])).toBeVisible();

      await call(leader, 'post', `/groups/${id}/members/${await idOf(asker)}/approve`);
      await refuse(names[0]).click();
      await expect(leader.getByRole('alert').filter({ hasText: 'Người này vừa rời đi hoặc đã được người khác xử lý.' })).toBeVisible();
      await expect(refuse(names[0])).toHaveCount(0);
      expect(await statusOf(asker)).toBe('ACTIVE');

      await asker.getByRole('button', { name: 'Hủy yêu cầu' }).click();
      await expect(asker.getByRole('alert').filter({ hasText: 'Bạn vừa được vào nhóm này' })).toBeVisible();
      await expect(asker.getByRole('button', { name: /bạn đang nghĩ gì/i })).toBeVisible();
      expect(await statusOf(asker)).toBe('ACTIVE');

      await call(leader, 'post', `/groups/${id}/members/${await idOf(banned)}/ban`);
      await leader.reload();
      await leader.getByRole('button', { name: `Bỏ cấm ${names[1]}` }).click();
      await expect(leader.getByText('Chưa cấm ai.')).toBeVisible();
      await tab(leader, 'Thành viên').click();
      await leader.getByRole('button', { name: `Tùy chọn cho thành viên ${names[0]}` }).click();
      await leader.getByRole('menuitem', { name: 'Mời ra khỏi nhóm' }).click();
      await leader.getByRole('dialog', { name: /^Mời/ }).getByRole('button', { name: 'Mời ra', exact: true }).click();
      await expect(leader.getByTestId('group-member')).toHaveCount(1);
      expect(await statusOf(asker)).toBeNull();
    });

    test('tên dài không dấu cách không làm trang tràn ngang; ngày vào nhóm và tiêu đề hộp hỏi hiện đủ', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv24@demo.test'),
        openAs(browser, baseURL, 'sv25@demo.test'),
      ]);
      const name = `${Date.now()}`.padEnd(95, 'Siêudàikhôngdấucách');
      const { id } = await makeGroup(leader, { name }, [member]);
      const body = unique('Bài nhóm tên dài');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      const long = 'NguyễnThịHoàngPhươngUyênĐặngTrầnBảoNgọc'.repeat(2);
      await leader.route('**/api/feed?*', async (r) => {
        const res = await r.fetch();
        const json = (await res.json()) as { items: { author: { name: string } }[] };
        for (const p of json.items) p.author.name = long;
        await r.fulfill({ response: res, json });
      });
      await leader.goto('/');
      await expect(post(leader, body).getByRole('link', { name })).toBeVisible();
      await expect(post(leader, body).getByRole('link', { name: long }).last()).toBeVisible();
      await noSideScroll(leader);
      await member.goto('/notifications');
      await expect(member.getByTestId('notification-item').filter({ hasText: name })).toBeVisible();
      await noSideScroll(member);

      await leader.route('**/members?status=ACTIVE*', async (r) => {
        const res = await r.fetch();
        const json = (await res.json()) as { items: { role: string; user: { name: string } }[] };
        for (const m of json.items) if (m.role === 'MEMBER') m.user.name = long;
        await r.fulfill({ response: res, json });
      });
      await leader.goto(`/groups/${id}?tab=members`);
      const cut = (el: Element) => el.scrollWidth > el.clientWidth;
      expect(await leader.getByText(/^Trưởng nhóm · Vào nhóm/).evaluate(cut)).toBe(false);
      await leader.getByRole('button', { name: `Tùy chọn cho thành viên ${long}` }).click();
      await leader.getByRole('menuitem', { name: 'Cấm vào nhóm' }).click();
      const ask = leader.getByRole('dialog', { name: `Cấm ${long}?` });
      expect(await ask.evaluate(cut)).toBe(false);
      await noSideScroll(leader);
    });

    test('không còn trong nhóm công khai: hết mục Sửa bài viết, vẫn xóa được bài của mình', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv30@demo.test'),
        openAs(browser, baseURL, 'sv31@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { approvePosts: true }, [member]);
      const body = unique('Bài cũ của tôi');
      const { id: postId } = await call(member, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      const menu = post(member, body).getByRole('button', { name: 'Tùy chọn cho bài viết' });
      const edit = member.getByRole('menuitem', { name: 'Sửa bài viết' });
      const remove = member.getByRole('menuitem', { name: 'Xóa', exact: true });

      // Còn trong nhóm: bài đang chờ và bài đã lên đều sửa được.
      await member.goto(`/groups/${id}`);
      await menu.click();
      await expect(edit).toBeVisible();
      await call(leader, 'post', `/groups/${id}/posts/${postId}/approve`, { topic: 'STUDY', body });
      await member.reload();
      await menu.click();
      await expect(edit).toBeVisible();
      await member.keyboard.press('Escape');

      // Tự rời ngay trên trang, rồi bị cấm.
      await member.getByRole('button', { name: 'Tùy chọn cho hội nhóm' }).click();
      await member.getByRole('menuitem', { name: 'Rời nhóm' }).click();
      await member.getByRole('dialog', { name: 'Rời nhóm này?' }).getByRole('button', { name: 'Rời nhóm' }).click();
      await expect(member.getByRole('button', { name: 'Vào nhóm' })).toBeVisible();
      await expect(post(member, body).getByRole('button', { name: 'Bình luận', exact: true })).toHaveCount(0);
      await menu.click();
      await expect(remove).toBeVisible();
      await expect(edit).toHaveCount(0);
      await call(leader, 'post', `/groups/${id}/members/${await idOf(member)}/ban`);
      for (const url of [`/groups/${id}`, `/search?q=${encodeURIComponent(body)}&tab=posts`]) {
        await member.goto(url);
        await menu.click();
        await expect(remove).toBeVisible();
        await expect(edit).toHaveCount(0);
      }
      await remove.click();
      await member.getByRole('dialog', { name: /Xóa/ }).getByRole('button', { name: 'Xóa', exact: true }).click();
      await expect(post(member, body)).toHaveCount(0);
    });

    test('trưởng nhóm chặn thành viên: bảng tin, tìm kiếm không còn bài; trong nhóm mình quản lý thì vẫn thấy và hộp có nói', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv26@demo.test'),
        openAs(browser, baseURL, 'sv27@demo.test'),
      ]);
      const target = (await (await member.request.get('/api/me')).json()) as { id: string; name: string };
      await leader.request.delete(`/api/blocks/${target.id}`); // dọn dư lần chạy trước
      const { id } = await makeGroup(leader, {}, [member]);
      const body = unique('Bài của người sắp bị chặn');
      const written = await call(member, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      await call(member, 'post', `/posts/${written.id}/comments`, { body: 'lời của người bị chặn' });
      for (const [url, left] of [
        [`/groups/${id}`, 1],
        ['/', 0],
        [`/search?q=${encodeURIComponent(body)}&tab=posts`, 0],
      ] as const) {
        await leader.request.delete(`/api/blocks/${target.id}`);
        await leader.goto(url);
        await post(leader, body).getByRole('button', { name: 'Tùy chọn cho bài viết' }).click();
        await leader.getByRole('menuitem', { name: `Chặn ${target.name}` }).click();
        const dialog = leader.getByRole('dialog', { name: `Chặn ${target.name}?` });
        await expect(dialog).toContainText('Bạn quản lý nhóm này nên vẫn thấy bài và bình luận của họ trong nhóm.');
        await dialog.getByRole('button', { name: 'Chặn', exact: true }).click();
        await expect(leader.getByText(`Đã chặn ${target.name}. Muốn bỏ chặn, vào Cài đặt, mục Người đã chặn.`)).toBeVisible();
        await leader.waitForLoadState('networkidle');
        await expect(post(leader, body)).toHaveCount(left);
        if (!left) continue;
        // Còn thấy vì mình quản lý nhóm, nhưng đã chặn rồi thì menu không mời chặn nữa.
        await post(leader, body)
          .getByRole('button', { name: /bình luận$/ })
          .first()
          .click();
        for (const noun of ['bài viết', 'bình luận']) {
          await post(leader, body)
            .getByRole('button', { name: `Tùy chọn cho ${noun}` })
            .click();
          await expect(leader.getByRole('menuitem', { name: 'Báo cáo' })).toBeVisible();
          await expect(leader.getByRole('menuitem', { name: /^Chặn/ })).toHaveCount(0);
          await leader.keyboard.press('Escape');
        }
      }
      await leader.request.delete(`/api/blocks/${target.id}`);
    });

    test('đang mở trang nhóm mà bị mời ra hoặc nhóm bị giải tán: trang tự chuyển sang màn đúng, không gọi lặp', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv28@demo.test'),
        openAs(browser, baseURL, 'sv29@demo.test'),
      ]);
      const { id, name } = await makeGroup(leader, { visibility: 'PRIVATE' }, [member]);
      const body = unique('Bài trong nhóm kín');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      await member.goto(`/groups/${id}`);
      await expect(post(member, body)).toBeVisible();
      const memberId = await idOf(member);
      await call(leader, 'delete', `/groups/${id}/members/${memberId}`, { status: 'ACTIVE' });
      await post(member, body).getByRole('button', { name: 'Thích', exact: true }).click();
      await expect(member.getByRole('button', { name: 'Xin vào nhóm' })).toBeVisible();
      await expect(member.getByTestId('post')).toHaveCount(0);
      await expect(member.getByText('Không tải được bài viết.')).toHaveCount(0);

      await call(leader, 'post', `/groups/${id}/invites`, { userId: memberId });
      await call(member, 'post', `/groups/${id}/join`);
      await member.goto(`/groups/${id}?tab=about`);
      await expect(tab(member, 'Bài viết')).toBeVisible();
      await call(leader, 'delete', `/groups/${id}`, { name });
      let calls = 0;
      member.on('request', (r) => void (r.url().endsWith(`/api/groups/${id}`) && calls++));
      await tab(member, 'Bài viết').click();
      await expect(member.getByText('Không tìm thấy nhóm này.')).toBeVisible();
      await expect(tab(member, 'Bài viết')).toHaveCount(0);
      const before = calls;
      await member.waitForTimeout(2500);
      expect(calls).toBe(before);
      expect(calls).toBeLessThanOrEqual(4);
    });

    test('bị cấm rồi mở bài của nhóm từ Tìm kiếm: không mời "Vào nhóm"; người chưa vào thì vẫn được mời', async ({ browser, baseURL }) => {
      const [leader, reader] = await Promise.all([
        openAs(browser, baseURL, 'sv12@demo.test'),
        openAs(browser, baseURL, 'sv13@demo.test'),
      ]);
      const { id } = await makeGroup(leader, {});
      const body = unique('Bài tìm thấy từ ngoài');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      const card = post(reader, body);
      const open = async () => {
        await reader.goto(`/search?q=${encodeURIComponent(body)}&tab=posts`);
        await card.getByRole('button', { name: '0 bình luận' }).click();
        await expect(card.getByText('Chưa có bình luận nào.')).toBeVisible();
        await reader.waitForLoadState('networkidle');
      };
      await open();
      await expect(card.getByText('Vào nhóm để bình luận.')).toBeVisible();
      await call(leader, 'post', `/groups/${id}/members/${await idOf(reader)}/ban`);
      await open();
      await expect(card.getByText('Vào nhóm để', { exact: false })).toHaveCount(0);
    });

    test('đang mở nhóm công khai thì bị cấm: bấm Thích hay gửi bình luận là mọi bài hết nút, câu báo không mời vào nhóm', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv34@demo.test'),
        openAs(browser, baseURL, 'sv35@demo.test'),
      ]);
      const { id } = await makeGroup(leader, {}, [member]);
      const bodies = [unique('Bài một'), unique('Bài hai')];
      for (const body of bodies) await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      const memberId = await idOf(member);
      const card = post(member, bodies[0]);
      const like = member.getByRole('button', { name: 'Thích', exact: true });
      for (const way of ['like', 'comment']) {
        await member.goto(`/groups/${id}`);
        await expect(like).toHaveCount(2);
        const comment = card.getByLabel('Viết bình luận');
        if (way === 'comment') {
          await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
          await comment.fill('Mình đồng ý');
        }
        await call(leader, 'post', `/groups/${id}/members/${memberId}/ban`);
        await (way === 'like' ? like.first() : card.getByRole('button', { name: 'Gửi bình luận' })).click();
        if (way === 'like') await expect(member.getByRole('alert').filter({ hasText: 'Bạn không còn ở trong nhóm này' })).toBeVisible();
        else await expect(card.getByRole('alert')).toContainText('Bạn không còn ở trong nhóm này');
        await expect(member.getByText('Bạn đã bị cấm vào nhóm này.')).toBeVisible();
        await expect(like).toHaveCount(0);
        await expect(comment).toHaveCount(0);
        await expect(member.getByText(/vào nhóm để/i)).toHaveCount(0);
        await call(leader, 'delete', `/groups/${id}/members/${memberId}`, { status: 'BANNED' });
        await call(leader, 'post', `/groups/${id}/invites`, { userId: memberId });
        await call(member, 'post', `/groups/${id}/join`);
      }
    });

    test('bảng tin có bài của nhóm riêng tư hoặc ẩn mà vừa bị cấm: bấm thì bài đi, còn câu báo; 404 vì lý do khác thì bài ở lại', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv34@demo.test'),
        openAs(browser, baseURL, 'sv35@demo.test'),
      ]);
      const memberId = await idOf(member);
      const gone = member.getByText('Bài này không còn xem được: đã bị xóa, hoặc bạn không còn ở trong nhóm.');
      for (const [visibility, way] of [['PRIVATE', 'like'], ['SECRET', 'comment']]) {
        const { id } = await makeGroup(leader, { visibility }, [member]);
        const body = unique('Bài kín');
        await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
        await member.goto('/');
        const card = post(member, body);
        await card.getByRole('button', { name: 'Bình luận', exact: true }).click();
        await card.getByLabel('Viết bình luận').fill('Mình đồng ý');
        const submit = card.getByRole('button', { name: 'Gửi bình luận' });
        const lost = (r: Route) => r.fulfill({ status: 404, json: { message: 'Không tìm thấy bình luận này.' } });
        await member.route('**/api/posts/*/comments', lost);
        await submit.click();
        await expect(card.getByRole('alert')).toHaveText('Không tìm thấy bình luận này.');
        await expect(card.getByLabel('Viết bình luận')).toHaveValue('Mình đồng ý');
        await member.unroute('**/api/posts/*/comments', lost);

        await call(leader, 'post', `/groups/${id}/members/${memberId}/ban`);
        await (way === 'like' ? card.getByRole('button', { name: 'Thích', exact: true }) : submit).click();
        await expect(gone).toBeInViewport();
        await expect(card).toHaveCount(0);
        await member.waitForTimeout(500);
        await expect(gone).toBeVisible();
      }
    });

    test('bài trong nhóm vừa bị xóa: người đang mở bấm Thích thì bài đi, câu báo còn', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv34@demo.test'),
        openAs(browser, baseURL, 'sv35@demo.test'),
      ]);
      const { id } = await makeGroup(leader, {}, [member]);
      const body = unique('Bài sắp xóa');
      const { id: postId } = await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      await member.goto(`/groups/${id}`);
      await expect(post(member, body)).toBeVisible();
      await call(leader, 'delete', `/posts/${postId}`);
      await post(member, body).getByRole('button', { name: 'Thích', exact: true }).click();
      await expect(post(member, body)).toHaveCount(0);
      await member.waitForTimeout(500);
      await expect(member.getByText('Bài này không còn xem được', { exact: false })).toBeVisible();
    });

    test('hai người cùng duyệt một yêu cầu: người bấm sau thấy lý do, danh sách tự đúng; số việc chờ thấy ngay ở đầu trang', async ({ browser, baseURL }) => {
      const [leader, asker] = await Promise.all([
        openAs(browser, baseURL, 'sv5@demo.test'),
        openAs(browser, baseURL, 'sv6@demo.test'),
      ]);
      const { id } = await makeGroup(leader, { visibility: 'PRIVATE' });
      await call(asker, 'post', `/groups/${id}/join`);
      await leader.goto(`/groups/${id}`);
      await expect(leader.getByRole('button', { name: '1 việc chờ duyệt' })).toBeInViewport({ ratio: 1 });
      await leader.getByRole('button', { name: '1 việc chờ duyệt' }).click();
      const approve = leader.getByRole('button', { name: /^Duyệt / });
      await expect(approve).toBeVisible();
      await call(leader, 'post', `/groups/${id}/members/${await idOf(asker)}/approve`);
      await approve.click();
      await expect(leader.getByRole('alert').filter({ hasText: 'Yêu cầu này không còn nữa.' })).toBeVisible();
      await expect(approve).toHaveCount(0);
      await expect(leader.getByText('Không có yêu cầu nào đang chờ.')).toBeVisible();
    });

    test('hộp Mời bạn bè: tìm chậm có khung chờ, hỏng có "Thử lại", bấm thì ra người', async ({ browser, baseURL }) => {
      const leader = await openAs(browser, baseURL, 'sv9@demo.test');
      const { id } = await makeGroup(leader, {});
      let broken = true;
      await leader.route('**/api/search/people?*', async (r) => {
        if (!broken) return r.continue();
        await new Promise((ok) => setTimeout(ok, 600));
        await r.fulfill({ status: 500, json: { message: 'lỗi thử' } });
      });
      await leader.goto(`/groups/${id}`);
      await leader.getByRole('button', { name: 'Mời bạn bè' }).click();
      const dlg = leader.getByRole('dialog', { name: 'Mời vào nhóm' });
      await expect(dlg.getByTestId('loading')).toHaveCount(0);
      await dlg.getByRole('searchbox').fill('nguyen');
      await expect(dlg.getByTestId('loading')).toBeVisible();
      await expect(dlg.getByText('Không tìm được.')).toBeVisible();
      broken = false;
      await dlg.getByRole('button', { name: 'Thử lại' }).click();
      await expect(dlg.getByRole('button', { name: /^Mời / }).first()).toBeVisible();
    });

    test('mở hộp soạn là gõ được ngay; không có khoảng trống thừa trên bài đầu', async ({ browser, baseURL }) => {
      const [leader, member] = await Promise.all([
        openAs(browser, baseURL, 'sv30@demo.test'),
        openAs(browser, baseURL, 'sv31@demo.test'),
      ]);
      await leader.goto('/groups');
      await leader.getByRole('button', { name: 'Tạo nhóm' }).click();
      await leader.keyboard.type('Gõ được ngay');
      await expect(leader.getByRole('dialog', { name: 'Tạo nhóm' }).getByLabel('Tên nhóm')).toHaveValue('Gõ được ngay');

      const { id } = await makeGroup(leader, {}, [member]);
      const body = unique('Bài đầu');
      await call(leader, 'post', `/groups/${id}/posts`, { topic: 'STUDY', body });
      await member.goto(`/groups/${id}`);
      const open = member.getByRole('button', { name: /bạn đang nghĩ gì/i });
      const above = (await open.boundingBox())!;
      const first = (await post(member, body).boundingBox())!;
      expect(first.y - (above.y + above.height)).toBeLessThanOrEqual(30);
      await open.click();
      await member.keyboard.type('Chào cả nhóm');
      await expect(member.getByRole('dialog', { name: 'Tạo bài viết' }).getByLabel('Nội dung')).toHaveValue('Chào cả nhóm');
    });
  });
}
