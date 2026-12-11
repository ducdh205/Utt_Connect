import { safeInternalPath } from '../src/safe-path';

describe('safeInternalPath', () => {
  it('giữ đường dẫn nội bộ hợp lệ (kèm query, hash)', () => {
    expect(safeInternalPath('/')).toBe('/');
    expect(safeInternalPath('/%09/x')).toBe('/%09/x');
    expect(safeInternalPath('/classes/1?tab=a#x')).toBe('/classes/1?tab=a#x');
  });
  it.each([
    '//evil.com',
    '/\\evil.com',
    '/\t/evil.com',
    '/\n/evil.com',
    '/\r/evil.com',
    '/ /evil.com',
    '/\u0000/evil.com',
    'https://evil.com',
    'evil.com',
    'javascript:alert(1)',
    '',
    null,
    undefined,
  ])('từ chối %j', (raw) => {
    expect(safeInternalPath(raw as string | null | undefined)).toBeNull();
  });
  it('với origin thật vẫn chỉ nhận cùng origin', () => {
    expect(safeInternalPath('/a/b?c=1', 'https://app.example')).toBe('/a/b?c=1');
    expect(safeInternalPath('//evil.com', 'https://app.example')).toBeNull();
  });
});
