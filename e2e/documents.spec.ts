import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

test('sinh viên tải tài liệu lên lớp, đánh giá, và thấy ở trang môn khi chọn Cả môn', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const section = items[0];
  const title = `Đề cương e2e ${Date.now()}`;

  await page.goto(`/classes/${section.id}?tab=documents`);
  await page.getByTestId('open-upload').click();
  await page.getByLabel(/^Tệp/).setInputFiles({ name: 'de-cuong.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByLabel('Tiêu đề').fill(title);
  await page.getByLabel('Cả môn').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Tải lên' }).click();
  const item = page.getByTestId('document-item').filter({ hasText: title });
  await expect(item).toBeVisible();
  await expect(item).toContainText('PDF');
  await item.getByRole('button', { name: 'Đánh giá 4 sao' }).click();
  await expect(item.getByTestId('doc-avg')).toContainText('4 sao (1)');

  await page.getByTestId('course-link').click();
  await expect(page.getByTestId('course-code')).toBeVisible({ timeout: 30_000 });
  const onCourse = page.getByTestId('document-item').filter({ hasText: title });
  await expect(onCourse).toBeVisible();

  // Dọn: gỡ tài liệu vừa tải (người tải gỡ được ngay trên trang môn).
  await onCourse.getByRole('button', { name: /^Gỡ tài liệu/ }).click();
  await expect(onCourse).toHaveCount(0);
});

test('tệp .exe đổi tên .pdf bị từ chối với thông báo tiếng Việt', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };
  await page.goto(`/classes/${items[0].id}?tab=documents`);
  await page.getByTestId('open-upload').click();
  await page.getByLabel(/^Tệp/).setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ\x90\x00 not a pdf') });
  await page.getByLabel('Tiêu đề').fill('Giả');
  await page.getByRole('dialog').getByRole('button', { name: 'Tải lên' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Loại tệp không được hỗ trợ');
});

test('giảng viên đổi phạm vi Lớp → Cả môn; sinh viên không thấy nút đổi', async ({ page }) => {
  const title = `Phạm vi e2e ${Date.now()}`;
  await loginDemo(page, 'gv1@demo.test');
  const taught = (await (await page.request.get('/api/sections')).json()) as { items: { id: string }[] };

  await loginDemo(page, 'sv1@demo.test');
  const mine = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const section = mine.items.find((s) => taught.items.some((t) => t.id === s.id));
  if (!section) throw new Error('sv1 và gv1 không chung lớp nào.');
  const up = await page.request.post('/api/documents', {
    multipart: { file: { name: 'a.pdf', mimeType: 'application/pdf', buffer: PDF }, title, courseId: section.course.id, sectionId: section.id, visibility: 'SECTION' },
  });
  expect(up.status()).toBe(201);

  await page.goto(`/classes/${section.id}?tab=documents`);
  const own = page.getByTestId('document-item').filter({ hasText: title });
  await expect(own).toBeVisible();
  await expect(own.getByTestId('visibility-toggle')).toHaveCount(0);

  await page.context().clearCookies();
  await loginDemo(page, 'gv1@demo.test');
  await page.goto(`/classes/${section.id}?tab=documents`);
  const item = page.getByTestId('document-item').filter({ hasText: title });
  await expect(item).toContainText('Chỉ lớp');
  const toggle = item.getByTestId('visibility-toggle');
  await toggle.getByRole('button', { name: 'Cả môn' }).click();
  await expect(toggle.getByRole('button', { name: 'Cả môn' })).toHaveAttribute('aria-pressed', 'true');
  await expect(item).toContainText('· Cả môn');

  await item.getByRole('button', { name: /^Gỡ tài liệu/ }).click();
  await expect(item).toHaveCount(0);
});
