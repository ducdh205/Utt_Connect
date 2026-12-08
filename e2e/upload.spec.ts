import { expect, test } from '@playwright/test';
import { loginDemo } from './helpers';

// Review Focus 2: tệp lớn phải qua được proxy Caddy (:8080), và quá 50 MB thì nhận 422 có message tiếng Việt.
const MB = 1024 * 1024;

test.describe('tải tệp qua proxy :8080', () => {
  test.setTimeout(180_000);

  test('40 MB → 201 và tải lại đúng kích thước', async ({ page }) => {
    await loginDemo(page);
    const res = await page.request.post('/api/uploads', {
      multipart: { file: { name: 'tep-40mb.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(40 * MB, 7) } },
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ name: 'tep-40mb.bin', mime: 'application/octet-stream', size: 40 * MB });

    // Người tải (tệp chưa gắn vào tin) tải lại được qua API, không qua URL MinIO.
    const link = await page.request.get(`/api/attachments/${body.id}/url`);
    expect(await link.json()).toEqual({ url: `/api/attachments/${body.id}/content` });
    const content = await page.request.get(`/api/attachments/${body.id}/content`);
    expect(content.status()).toBe(200);
    expect((await content.body()).length).toBe(40 * MB);
  });

  test('51 MB → 422 FILE_TOO_LARGE, message tiếng Việt', async ({ page }) => {
    await loginDemo(page);
    const res = await page.request.post('/api/uploads', {
      multipart: { file: { name: 'tep-51mb.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(51 * MB, 7) } },
    });
    expect(res.status()).toBe(422);
    expect(await res.json()).toEqual({ code: 'FILE_TOO_LARGE', message: 'Tệp vượt quá 50 MB' });
  });
});
