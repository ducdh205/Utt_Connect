import { toSearch, vnSortKey } from '../src/search';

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

describe('vnSortKey', () => {
  it('tên trước, rồi họ đệm', () => {
    expect(vnSortKey('Phạm Đào Anh')).toBe('anh pham dao');
  });
  it('một từ: tên và dấu cách cuối ("anh ")', () => {
    expect(vnSortKey('Anh')).toBe('anh ');
  });
  it('sắp An < Bình < Chi', () => {
    const names = ['Lê Chi', 'Trần Thị Bình', 'Nguyễn Văn An'];
    expect(names.sort((a, b) => (vnSortKey(a) < vnSortKey(b) ? -1 : 1))).toEqual(['Nguyễn Văn An', 'Trần Thị Bình', 'Lê Chi']);
  });
});
