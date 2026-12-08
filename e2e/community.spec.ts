import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

test('cộng đồng: đăng bài Bạn học trong dialog, người khác liên hệ mở chat, chuyển tab, huy hiệu trên hồ sơ', async ({ page, browser, baseURL }) => {
  await loginDemo(page, 'sv1@demo.test');
  const body = `Tìm bạn học e2e ${Date.now()}`;
  await page.goto('/community');
  const tabs = page.getByRole('tablist', { name: 'Chuyên mục cộng đồng' });
  for (const name of ['Bạn học', 'Gia sư', 'Phòng trọ', 'Ở ghép', 'Đồ thất lạc', 'Việc làm']) {
    await expect(tabs.getByRole('tab', { name })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Đăng bài: Bạn học' }).click();
  const dlg = page.getByRole('dialog', { name: 'Đăng bài: Bạn học' });
  await dlg.getByLabel('Nội dung').fill(body);
  await dlg.getByRole('button', { name: 'Đăng bài', exact: true }).click();
  const item = page.getByTestId('community-item').filter({ hasText: body });
  await expect(item).toBeVisible();
  await expect(item.getByRole('button', { name: 'Liên hệ' })).toHaveCount(0);

  await tabs.getByRole('tab', { name: 'Việc làm' }).click();
  await expect(page.getByRole('tabpanel')).not.toContainText(body);
  await tabs.getByRole('tab', { name: 'Việc làm' }).press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'Bạn học' })).toHaveAttribute('aria-selected', 'true');

  const ctx2 = await browser.newContext({ baseURL, viewport: { width: 375, height: 800 } });
  const other = await ctx2.newPage();
  await loginDemo(other, 'sv2@demo.test');
  await other.goto('/community');
  await other.getByTestId('community-item').filter({ hasText: body }).getByRole('button', { name: 'Liên hệ' }).click();
  await expect(other).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await other.goto('/community');
  await other.getByTestId('community-item').filter({ hasText: body }).getByRole('link').first().click();
  await expect(other).toHaveURL(/\/u\/[0-9a-f-]{36}$/);
  await expect(other.getByTestId('badges')).toContainText('Điểm uy tín: 0');
  await ctx2.close();
});
