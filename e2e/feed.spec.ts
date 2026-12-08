import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

test('bài chứa <script> hiện thành chữ, không chạy mã', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await loginDemo(page, 'sv1@demo.test');
  await page.goto('/');
  await page.getByRole('button', { name: 'Đăng bài' }).click();
  const sheet = page.getByRole('dialog', { name: 'Soạn bài viết' });
  await sheet.getByLabel('Chủ đề').selectOption({ label: 'Hỏi đáp' });
  const text = `<script>alert(1)</script> ${Date.now()}`;
  await sheet.getByLabel('Nội dung').fill(text);
  await sheet.getByRole('button', { name: 'Đăng', exact: true }).click();
  const post = page.getByTestId('post').filter({ hasText: text }).first();
  await expect(post).toBeVisible();
  await expect(post).toContainText('<script>alert(1)</script>');
  await expect(post.locator('script')).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(dialogs).toEqual([]);
});

test('cuộn vô hạn tải trang 2; thích và bình luận', async ({ page }) => {
  await loginDemo(page, 'sv2@demo.test');
  const tag = `cuon-${Date.now()}`;
  // Chắc chắn có hơn 20 bài để có trang 2.
  for (let i = 0; i < 22; i++) {
    const res = await page.request.post('/api/posts', { data: { topic: 'LIFE', body: `${tag} bài ${i}` } });
    expect(res.ok()).toBeTruthy();
  }
  await page.goto('/');
  const posts = page.getByTestId('post');
  await expect(posts.first()).toBeVisible();
  await expect.poll(() => posts.count()).toBeGreaterThanOrEqual(20);
  const before = await posts.count();
  await page.mouse.wheel(0, 100_000);
  await page.getByText('Bạn đã xem hết bài viết.').or(page.getByTestId('post').nth(before)).first().waitFor();
  await expect.poll(() => posts.count()).toBeGreaterThan(before);

  // Thích rồi bỏ thích
  const first = posts.first();
  const likes = first.getByTestId('like-count');
  const n = Number(await likes.textContent());
  await first.getByRole('button', { name: 'Thích', exact: true }).click();
  await expect(likes).toHaveText(String(n + 1));
  await first.getByRole('button', { name: 'Bỏ thích' }).click();
  await expect(likes).toHaveText(String(n));

  // Bình luận
  await first.getByRole('button', { name: 'Bình luận' }).click();
  const sheet = page.getByRole('dialog', { name: 'Bình luận' });
  await sheet.getByLabel('Viết bình luận').fill('Bình luận thử\ndòng hai');
  await sheet.getByRole('button', { name: 'Gửi bình luận' }).click();
  await expect(sheet.getByTestId('comment').last()).toContainText('Bình luận thử');
  await sheet.getByRole('button', { name: 'Đóng' }).click();
  await expect(first.getByTestId('comment-count')).not.toHaveText('0');
});

test('lọc theo chủ đề', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const body = `sukien-${Date.now()}`;
  await page.request.post('/api/posts', { data: { topic: 'EVENT', body } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sự kiện', exact: true }).click();
  await expect(page.getByTestId('post').filter({ hasText: body })).toBeVisible();
  await page.getByRole('button', { name: 'Học tập', exact: true }).click();
  await expect(page.getByTestId('post').filter({ hasText: body })).toHaveCount(0);
});
