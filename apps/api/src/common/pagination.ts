import type { Page } from '@utt/shared';

/** `rows` là kết quả truy vấn lấy `limit + 1` dòng; dòng thừa chỉ báo còn trang sau. */
export function paginate<T>(rows: T[], limit: number, cursorOf: (t: T) => string): Page<T> {
  if (rows.length <= limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, limit);
  return { items, nextCursor: cursorOf(items[items.length - 1]) };
}
