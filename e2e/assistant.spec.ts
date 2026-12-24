import { expect, test } from '@playwright/test';
import { expectFocusKept, loginDemo } from './helpers';

function pdfWithText(text: string): Buffer {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objs = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 200]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>',
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('tab Trợ lý: hỏi trả lời từ tài liệu kèm thẻ nguồn; câu ngoài tài liệu báo chưa tìm thấy', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { id: string; course: { id: string } }[] };
  const courseId = items[0].course.id;
  const marker = `Quy tac cham diem chuyen can ${Date.now()}`;
  const title = `Tài liệu trợ lý e2e ${Date.now()}`;
  const up = await page.request.post('/api/documents', {
    multipart: { courseId, sectionId: items[0].id, title, visibility: 'SECTION', file: { name: 'tl.pdf', mimeType: 'application/pdf', buffer: pdfWithText(marker) } },
  });
  expect(up.ok()).toBeTruthy();
  const doc = (await up.json()) as { id: string };

  await page.goto(`/courses/${courseId}?tab=assistant`);
  await expect(page.getByTestId('assistant-empty')).toBeVisible({ timeout: 30_000 });

  // Worker nạp tài liệu bất đồng bộ: hỏi lại tới khi có nguồn.
  await expect(async () => {
    await page.getByLabel('Câu hỏi của bạn').fill(marker);
    await page.getByRole('button', { name: 'Hỏi' }).click();
    await expect(page.getByTestId('assistant-source').first()).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId('assistant-source').first()).toContainText(title);

  await page.getByLabel('Câu hỏi của bạn').fill('Hôm nay thời tiết Hà Nội thế nào xin cho biết');
  await page.getByRole('button', { name: 'Hỏi' }).click();
  await expect(page.getByTestId('assistant-answer').last()).toContainText('Chưa tìm thấy trong tài liệu môn học');

  await page.request.delete(`/api/documents/${doc.id}`);
});

test('trợ lý lỗi: câu vừa gõ và các câu trả lời trước còn nguyên; đang tìm thì có khung chờ', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { course: { id: string } }[] };
  let reply: 'ok' | 'bận' | 'mạng' = 'ok';
  await page.route('**/ai/ask', async (r) => {
    await new Promise((ok) => setTimeout(ok, 700));
    if (reply === 'mạng') return r.abort();
    if (reply === 'bận') return r.fulfill({ status: 429, json: { code: 'RATE_LIMITED', message: 'Bạn hỏi hơi nhanh, chờ một chút nhé.' } });
    await r.fulfill({ json: { answer: 'Trả lời thứ nhất', sources: [{ documentId: 'd', title: 'Chương 2', page: 12 }] } });
  });
  await page.goto(`/courses/${items[0].course.id}?tab=assistant`);
  const box = page.getByLabel('Câu hỏi của bạn');
  await box.fill('Câu một');
  await page.getByRole('button', { name: 'Hỏi', exact: true }).click();
  await expect(page.getByTestId('loading')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đang tìm…' })).toBeVisible();
  await expect(page.getByTestId('assistant-source')).toHaveText('Chương 2, trang 12');
  await expect(page.getByTestId('loading')).toHaveCount(0);
  for (const [kind, message] of [['bận', 'Bạn hỏi hơi nhanh'], ['mạng', '']] as const) {
    reply = kind;
    await box.fill(`Câu hỏng ${kind}`);
    await page.getByRole('button', { name: 'Hỏi', exact: true }).click();
    await expect(page.getByTestId('assistant').getByRole('alert')).toContainText(message);
    await expect(box).toHaveValue(`Câu hỏng ${kind}`);
    await expect(page.getByTestId('assistant-answer')).toHaveCount(1);
  }
});

test('trợ lý: đang hỏi mà sang tab khác, quay lại vẫn đủ câu trả lời và chữ đang gõ; hỏi xong tiêu điểm còn ở đó', async ({ page }) => {
  await loginDemo(page, 'sv1@demo.test');
  const { items } = (await (await page.request.get('/api/sections')).json()) as { items: { course: { id: string } }[] };
  let release = () => {};
  let held = Promise.resolve();
  await page.route('**/ai/ask', async (r) => {
    await held;
    await r.fulfill({ json: { answer: `Đáp: ${(r.request().postDataJSON() as { question: string }).question}`, sources: [] } });
  });
  await page.goto(`/courses/${items[0].course.id}?tab=assistant`);
  const box = page.getByLabel('Câu hỏi của bạn');
  const ask = page.getByRole('button', { name: 'Hỏi', exact: true });
  await box.fill('Câu một');
  await ask.press('Enter');
  await expect(page.getByText('Đáp: Câu một')).toBeVisible();
  await page.waitForTimeout(300);
  await expectFocusKept(page, 'hỏi trợ lý');

  held = new Promise<void>((ok) => (release = ok));
  await box.fill('Câu hai');
  await ask.press('Enter');
  await expect(page.getByRole('button', { name: 'Đang tìm…' })).toBeVisible();
  await page.getByRole('tab', { name: 'Kinh nghiệm' }).click();
  release();
  await page.waitForTimeout(500);
  await page.getByRole('tab', { name: 'Trợ lý' }).click();
  await expect(page.getByText('Đáp: Câu một')).toBeVisible();
  await expect(page.getByText('Đáp: Câu hai')).toBeVisible();
  await box.fill('Câu ba đang gõ');
  await page.getByRole('tab', { name: 'Kinh nghiệm' }).click();
  await page.getByRole('tab', { name: 'Trợ lý' }).click();
  await expect(box).toHaveValue('Câu ba đang gõ');
});
