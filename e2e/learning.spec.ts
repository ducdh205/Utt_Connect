import { expect, test } from '@playwright/test';
import { expectFocusKept, loginDemo } from './helpers';

async function firstCourseId(page: import('@playwright/test').Page) {
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  return items[0].course.id;
}

test('sinh viên đặt câu hỏi, giảng viên trả lời, người hỏi chọn đáp án', async ({ page }) => {
  const title = `Câu hỏi e2e ${Date.now()}`;
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  await page.goto(`/courses/${courseId}?tab=qa`);
  await page.getByTestId('ask-open').click();
  const dialog = page.getByRole('dialog', { name: 'Đặt câu hỏi' });
  await dialog.getByLabel('Tiêu đề').fill(title);
  await dialog.getByLabel('Nội dung').fill('Ai giải thích giúp mình chương 2?');
  await dialog.getByRole('button', { name: 'Đăng câu hỏi' }).click();
  const item = page.getByTestId('question-item').filter({ hasText: title });
  await expect(item).toBeVisible();
  await item.getByLabel('Câu trả lời của bạn').fill('Xem lại ví dụ 3');
  await item.getByRole('button', { name: 'Gửi trả lời' }).click();
  await expect(item.getByTestId('answer-item')).toHaveCount(1);
  await item.getByRole('button', { name: 'Chọn là đáp án' }).click();
  await expect(item.getByText('Đáp án được chọn')).toBeVisible();
});

test('sinh viên chưa học xong môn chỉ đọc kinh nghiệm, không có biểu mẫu viết', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  await page.goto(`/courses/${courseId}?tab=experience`);
  await expect(page.getByRole('heading', { name: 'Kinh nghiệm' })).toBeVisible();
  await expect(page.getByText(/Chỉ sinh viên đã học xong môn này/)).toBeVisible();
  await expect(page.getByTestId('review-form')).toHaveCount(0);
});

test('menu tin nhắn của mình: lưu thành câu hỏi, hiện liên kết tới câu hỏi', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/conversations')).json()) as { items: { id: string; type: string; sectionId: string | null }[] };
  const conv = items.find((c) => c.sectionId && c.type === 'SECTION');
  test.skip(!conv, 'Không có hội thoại lớp trong dữ liệu demo.');
  const text = `Hỏi từ chat ${Date.now()}`;
  await page.request.post(`/api/conversations/${conv!.id}/messages`, { data: { clientId: `e2e-${Date.now()}`, body: text } });
  await page.goto(`/chat/${conv!.id}`);
  const bubble = page.getByTestId('message').filter({ hasText: text });
  await bubble.getByRole('button', { name: 'Tùy chọn cho tin nhắn của bạn' }).click();
  await page.getByRole('menuitem', { name: 'Lưu thành câu hỏi' }).click();
  const notice = page.getByTestId('message-menu-notice');
  await expect(notice).toContainText('Đã lưu thành câu hỏi của môn');
  await notice.getByRole('link', { name: 'Xem câu hỏi' }).click();
  await expect(page.getByTestId('question-item').filter({ hasText: text })).toBeVisible();
});

const refresh = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

test('mở câu hỏi từ thông báo: hiện đúng câu đó và câu trả lời, kể cả khi nó không ở trang đầu', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  const ask = async (title: string) =>
    (await (await page.request.post(`/api/courses/${courseId}/questions`, { data: { title, body: 'x' } })).json()) as { id: string };
  const old = await ask(`Câu hỏi cũ ${Date.now()}`);
  await page.request.post(`/api/questions/${old.id}/answers`, { data: { body: 'Trả lời cho câu cũ' } });
  // Trang đầu của danh sách không có câu cũ.
  await page.route(/\/api\/courses\/[^/]+\/questions/, async (r) => {
    const res = await r.fetch();
    const page1 = (await res.json()) as { items: { id: string }[] };
    await r.fulfill({ response: res, json: { ...page1, items: page1.items.filter((q) => q.id !== old.id) } });
  });
  await page.goto(`/courses/${courseId}?tab=qa&q=${old.id}`);
  await expect(page.getByTestId('question-item').first()).toContainText('Câu hỏi cũ');
  await expect(page.getByTestId('answer-item')).toContainText('Trả lời cho câu cũ');
  await expect(page.getByTestId('question-item').filter({ hasText: 'Câu hỏi cũ' })).toHaveCount(1);

  // Đang gõ câu trả lời mà trang tự làm mới: chữ còn nguyên.
  await page.getByLabel('Câu trả lời của bạn').fill('Đang gõ dở');
  const again = page.waitForResponse(/\/api\/questions\//);
  await refresh(page);
  await again;
  await expect(page.getByLabel('Câu trả lời của bạn')).toHaveValue('Đang gõ dở');

  // Xóa câu đang mở thì nó biến mất hẳn, không báo lỗi.
  await page.getByTestId('question-item').first().getByRole('button', { name: /Tùy chọn/ }).first().click();
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa' }).click();
  await expect(page.getByTestId('question-item').filter({ hasText: 'Câu hỏi cũ' })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('đang viết kinh nghiệm mà trang tự làm mới: chữ và độ khó còn nguyên', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  await page.route('**/reviews/status', (r) => r.fulfill({ json: { completed: true, mine: null } }));
  await page.goto(`/courses/${courseId}?tab=experience`);
  await page.getByLabel('Kinh nghiệm học môn này').fill('Nên làm bài tập sớm');
  await page.getByRole('radio', { name: '4 - khó' }).check({ force: true });
  const again = page.waitForResponse(/\/reviews\/status$/);
  await refresh(page);
  await again;
  await expect(page.getByLabel('Kinh nghiệm học môn này')).toHaveValue('Nên làm bài tập sớm');
  await expect(page.getByRole('radio', { name: '4 - khó' })).toBeChecked();
});

test('Lịch: hai hạn cùng thứ, cùng ngày nhưng khác tháng phân biệt được; hạn đã qua ghi "Đã qua" và không cam', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-02-11T05:00:00Z') });
  await loginDemo(page, 'sv1@demo.test');
  const d = (id: string, title: string, kind: string, dueAt: string) => ({ id, sectionId: 's', title, kind, dueAt, courseName: 'Môn A', sectionCode: '01' });
  // 12/02/2027 và 12/03/2027 đều là thứ Sáu.
  await page.route('**/api/deadlines', (r) =>
    r.fulfill({ json: { items: [
      d('0', 'Bài sáng nay', 'SUBMISSION', '2027-02-11T01:00:00Z'),
      d('1', 'Bài tập 3', 'SUBMISSION', '2027-02-12T16:59:00Z'),
      d('2', 'Giữa kỳ', 'EXAM', '2027-03-12T00:30:00Z'),
    ] } }),
  );
  await page.goto('/calendar');
  const row = (text: string) => page.getByTestId('deadline-item').filter({ hasText: text });
  await expect(row('Bài tập 3')).toContainText('Nộp bài · 23:59 12/02');
  await expect(row('Giữa kỳ')).toContainText('Thi · 07:30 12/03');
  await expect(row('Bài sáng nay')).toContainText('Đã qua');
  // Ô ngày không bị kéo dài theo chiều cao của thẻ.
  expect((await row('Bài tập 3').getByTestId('date-box').boundingBox())!.height).toBeLessThan(60);
  const color = (text: string) => row(text).getByTestId('date-box').evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await color('Bài sáng nay')).toBe(await color('Giữa kỳ'));
  expect(await color('Bài tập 3')).not.toBe(await color('Giữa kỳ'));
});

test('chữ phóng to 200% ở 375px: trang môn học, lịch, tài liệu và Chợ không tràn ngang', async ({ page }) => {
  await loginDemo(page, 'gv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const course = `/courses/${items[0].course.id}`;
  for (const path of [course, `${course}?tab=qa`, `${course}?tab=experience`, `${course}?tab=assistant`, `/classes/${items[0].id}?tab=documents`, '/calendar', '/market']) {
    await page.goto(path);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await page.waitForLoadState('networkidle');
    if (path.includes('documents')) await expect(page.getByTestId('document-item').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  // Nút "+" không nằm đè lên bộ lọc.
  const plus = (await page.getByRole('button', { name: 'Đăng tin bán' }).boundingBox())!;
  const mine = (await page.getByText('Chỉ tin của tôi').boundingBox())!;
  const apart = mine.x + mine.width <= plus.x || mine.y + mine.height <= plus.y || mine.y >= plus.y + plus.height;
  expect(apart).toBe(true);
});

test('môn học: sang tab khác hay mở câu khác thì câu trả lời, câu hỏi, kinh nghiệm đang gõ còn nguyên', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  const made: string[] = [];
  for (const n of [1, 2]) {
    const res = await page.request.post(`/api/courses/${courseId}/questions`, { data: { title: `Giữ chữ ${n} ${Date.now()}`, body: 'x' } });
    made.push(((await res.json()) as { id: string }).id);
  }
  await page.route('**/reviews/status', (r) => r.fulfill({ json: { completed: true, mine: null } }));
  // Mở từ thông báo: địa chỉ có mã câu hỏi.
  await page.goto(`/courses/${courseId}?tab=qa&q=${made[0]}`);
  const item = (n: number) => page.getByTestId('question-item').filter({ hasText: `Giữ chữ ${n}` }).first();
  const answer = (n: number) => item(n).getByLabel('Câu trả lời của bạn');
  const open = (n: number) => item(n).getByRole('button', { name: /Giữ chữ/ }).first().click();
  await answer(1).fill('Trả lời dở một');
  await open(2);
  await answer(2).fill('Trả lời dở hai');
  await expect(answer(1)).toBeHidden();
  await open(1);
  await expect(answer(1)).toHaveValue('Trả lời dở một');
  await page.getByTestId('ask-open').click();
  await page.getByRole('dialog').getByLabel('Tiêu đề').fill('Câu hỏi dở');
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy' }).click();

  await page.getByRole('tab', { name: 'Kinh nghiệm' }).click();
  await page.getByLabel('Kinh nghiệm học môn này').fill('Kinh nghiệm dở');
  await page.getByRole('tab', { name: 'Hỏi đáp' }).click();
  await expect(answer(1)).toHaveValue('Trả lời dở một');
  await open(2);
  await expect(answer(2)).toHaveValue('Trả lời dở hai');
  await page.getByTestId('ask-open').click();
  await expect(page.getByRole('dialog').getByLabel('Tiêu đề')).toHaveValue('Câu hỏi dở');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Kinh nghiệm' }).click();
  await expect(page.getByLabel('Kinh nghiệm học môn này')).toHaveValue('Kinh nghiệm dở');
});

test('chọn đáp án: chỉ nút đó báo đang chờ; gửi trả lời và chọn xong thì tiêu điểm không rơi về đầu trang', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  const res = await page.request.post(`/api/courses/${courseId}/questions`, { data: { title: `Đáp án ${Date.now()}`, body: 'x' } });
  const { id } = (await res.json()) as { id: string };
  await page.goto(`/courses/${courseId}?tab=qa&q=${id}`);
  const item = page.getByTestId('question-item').first();
  await item.getByLabel('Câu trả lời của bạn').fill('Xem ví dụ 3');
  await item.getByRole('button', { name: 'Gửi trả lời' }).press('Enter');
  await expect(item.getByTestId('answer-item')).toHaveCount(1);
  await expect(item.getByLabel('Câu trả lời của bạn')).toHaveValue('');
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'gửi trả lời');

  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route('**/accept', async (r) => {
    await held;
    await r.continue();
  });
  await item.getByRole('button', { name: 'Chọn là đáp án' }).press('Enter');
  await expect(item.getByRole('button', { name: 'Đang chọn…' })).toBeVisible();
  await expect(item.getByRole('button', { name: 'Đang gửi…' })).toHaveCount(0);
  release();
  await expect(item.getByText('Đáp án được chọn')).toBeVisible();
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'chọn đáp án');
});

test('lưu kinh nghiệm xong mà tải lại hỏng: ô viết và danh sách vẫn là bài vừa lưu', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const courseId = await firstCourseId(page);
  const old = { id: 'r1', courseId, body: 'Bài cũ', difficulty: 2, author: { id: 'u', name: 'Tôi' }, createdAt: new Date().toISOString() };
  let broken = false;
  await page.route(/\/reviews(\/status|\?.*)?$/, (r) => {
    if (r.request().method() === 'POST') {
      broken = true;
      return r.fulfill({ json: { ...old, ...(r.request().postDataJSON() as object) } });
    }
    if (broken) return r.fulfill({ status: 500, json: { code: 'INTERNAL', message: 'lỗi thử' } });
    return r.fulfill({ json: r.request().url().endsWith('/status') ? { completed: true, mine: old } : { items: [old], nextCursor: null } });
  });
  await page.goto(`/courses/${courseId}?tab=experience`);
  const box = page.getByLabel('Kinh nghiệm học môn này');
  await expect(box).toHaveValue('Bài cũ');
  await box.fill('Bài mới viết');
  await page.getByRole('radio', { name: '4 - khó' }).check({ force: true });
  await page.getByRole('button', { name: 'Cập nhật' }).click();
  await expect(page.getByText('Đã lưu kinh nghiệm của bạn.')).toBeVisible();
  await expect(box).toHaveValue('Bài mới viết');
  await expect(page.getByRole('radio', { name: '4 - khó' })).toBeChecked();
  await expect(page.getByTestId('review-item')).toHaveCount(1);
  await expect(page.getByTestId('review-item')).toContainText('Bài mới viết');
});
