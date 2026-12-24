import type { Page } from '@utt/shared';
import { invalid } from './errors';

export interface PageOptions {
  cursor?: string;
  limit?: number;
}

/** Vị trí của một dòng khi sắp theo (createdAt, id). */
export interface Anchor {
  createdAt: Date;
  id: string;
}

export const NEWEST_FIRST = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
export const OLDEST_FIRST = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

/** Điều kiện `where`: các dòng nằm trước / sau `anchor` theo (createdAt, id). */
export const olderThan = ({ createdAt, id }: Anchor) => ({
  OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }],
});
export const newerThan = ({ createdAt, id }: Anchor) => ({
  OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }],
});

/** Như trên nhưng nhận con trỏ từ client; không có con trỏ thì không lọc. */
export const olderThanCursor = (cursor?: string) => (cursor ? olderThan(decodeCursor(cursor)) : {});
export const newerThanCursor = (cursor?: string) => (cursor ? newerThan(decodeCursor(cursor)) : {});

export function clampLimit(limit: number | undefined, fallback = 20, max = 50): number {
  if (limit === undefined || !Number.isFinite(limit)) return fallback;
  return Math.min(max, Math.max(1, Math.floor(limit)));
}

/** Con trỏ đục: base64url của `createdAt|id` (createdAt dạng ISO UTC). */
export function encodeCursor({ createdAt, id }: Anchor): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString('base64url');
}

/** Năm 0000 thì JavaScript hiểu nhưng Postgres báo lỗi, nên coi là con trỏ hỏng. */
export function decodeCursor(raw: string): Anchor {
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const match = /^((?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-zA-Z-]{1,64})$/.exec(text);
  const createdAt = new Date(match?.[1] ?? NaN);
  if (!match || Number.isNaN(createdAt.getTime())) throw invalid('Con trỏ phân trang không hợp lệ.');
  return { createdAt, id: match[2] };
}

/** `rows` là kết quả truy vấn lấy `limit + 1` dòng; dòng thừa chỉ báo còn trang sau. */
export function paginate<T>(rows: T[], limit: number, cursorOf: (row: T) => string): Page<T> {
  if (rows.length <= limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, limit);
  return { items, nextCursor: cursorOf(items[items.length - 1]) };
}

/** `paginate` với con trỏ (createdAt, id). */
export const cursorPage = <T extends Anchor>(rows: T[], limit: number): Page<T> => paginate(rows, limit, encodeCursor);
