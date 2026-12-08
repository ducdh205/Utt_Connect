import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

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
