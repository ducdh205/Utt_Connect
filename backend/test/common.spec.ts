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
    expect(() => requireText('\u0000', 'Nội dung', 10)).toThrow('Nội dung có ký tự không hợp lệ.');
    expect(requireText(' a\nb ', 'Nội dung', 10)).toBe('a\nb');
  });
  it('chỉ có ký tự vô hình thì là để trống; ký tự vô hình lẫn trong chữ thì giữ nguyên', () => {
    for (const text of ['\u200b', '\u3164', '\ufe0f', '\u2800', ' \u00ad\u200d\n\u{e0020}', '\u0001\u009f'])
      expect(() => requireText(text, 'Nội dung', 10)).toThrow('Nội dung không được để trống.');
    for (const text of ['👨‍👩‍👧', '❤️', 'a\u200bb', '.', '\u{1fae9}']) expect(requireText(text, 'Nội dung', 10)).toBe(text);
  });
});
