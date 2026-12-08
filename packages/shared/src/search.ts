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
