/** Thoát ký tự đại diện của LIKE (\, %, _) để chuỗi người dùng nhập được so khớp nguyên văn. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, '\\$&');
}
