import { paginate } from '../src/utils/pagination';
import { requireText } from '../src/utils/validation';

describe('paginate', () => {
  it('còn trang sau thì cắt dòng thừa và trả nextCursor', () => {
    expect(paginate(['a', 'b', 'c'], 2, (s) => s)).toEqual({ items: ['a', 'b'], nextCursor: 'b' });
  });
  it('hết dữ liệu thì nextCursor null', () => {
    expect(paginate(['a', 'b'], 2, (s) => s)).toEqual({ items: ['a', 'b'], nextCursor: null });
    expect(paginate([], 2, (s: string) => s)).toEqual({ items: [], nextCursor: null });
  });
});

describe('requireText', () => {
  it('ký tự \\u0000 (Postgres không lưu được) → 422', () => {
    expect(() => requireText('a\u0000b', 'Nội dung', 10)).toThrow('Nội dung có ký tự không hợp lệ.');
    expect(requireText(' a\nb ', 'Nội dung', 10)).toBe('a\nb');
  });
});
