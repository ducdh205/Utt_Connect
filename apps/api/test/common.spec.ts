import { paginate } from '../src/common/pagination';

describe('paginate', () => {
  it('còn trang sau thì cắt dòng thừa và trả nextCursor', () => {
    expect(paginate(['a', 'b', 'c'], 2, (s) => s)).toEqual({ items: ['a', 'b'], nextCursor: 'b' });
  });
  it('hết dữ liệu thì nextCursor null', () => {
    expect(paginate(['a', 'b'], 2, (s) => s)).toEqual({ items: ['a', 'b'], nextCursor: null });
    expect(paginate([], 2, (s: string) => s)).toEqual({ items: [], nextCursor: null });
  });
});
