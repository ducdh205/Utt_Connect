/** Chuẩn hóa tên để tìm kiếm: NFC → chữ thường → bỏ dấu → đ→d → gộp khoảng trắng. */
export function toSearch(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Khóa sắp xếp theo thứ tự Việt Nam: tên (từ cuối) trước, rồi họ và đệm.
 * Tên một từ cho 'anh ' (có dấu cách cuối).
 */
export function vnSortKey(name: string): string {
  const words = toSearch(name).split(' ');
  const given = words.pop() ?? '';
  return `${given} ${words.join(' ')}`;
}

/** So sánh hai tên theo thứ tự Việt Nam (dùng cho Array.sort). */
export function compareVnName(a: string, b: string): number {
  const ka = vnSortKey(a);
  const kb = vnSortKey(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
