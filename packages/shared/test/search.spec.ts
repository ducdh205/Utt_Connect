import { toSearch } from '../src/search';

describe('toSearch', () => {
  it('bỏ dấu và đ→d', () => {
    expect(toSearch('Đinh Hoàng Đức')).toBe('dinh hoang duc');
  });
  it('nhận chuỗi Unicode tổ hợp (NFD), ví dụ dán từ PDF', () => {
    expect(toSearch('Đinh Hoàng Đức'.normalize('NFD'))).toBe('dinh hoang duc');
  });
  it('gộp khoảng trắng và chữ thường', () => {
    expect(toSearch('  NGUYỄN   Văn  A ')).toBe('nguyen van a');
  });
});
