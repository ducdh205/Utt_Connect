import { loadEnv } from '../src/config/env';
import { StorageService } from '../src/common/storage.service';

describe('StorageService', () => {
  const storage = new StorageService(loadEnv(process.env));

  it('put, signedUrl tải được, remove xóa được', async () => {
    const key = `t1/${Date.now()}.txt`;
    await storage.put(key, Buffer.from('xin chào'), 'text/plain');
    const url = await storage.signedUrl(key);
    expect(url).toContain('X-Amz-Expires=300');
    const ok = await fetch(url);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('xin chào');
    await storage.remove(key);
    expect((await fetch(url)).status).toBe(404);
  });
});
