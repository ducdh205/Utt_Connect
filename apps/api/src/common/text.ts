/** Cắt chuỗi dài còn 200 ký tự đầu, thêm dấu … */
export const excerpt = (s: string): string => (s.length > 200 ? `${s.slice(0, 200)}…` : s);
