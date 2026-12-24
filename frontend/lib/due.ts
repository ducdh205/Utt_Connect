import type { DeadlineDto } from '@utt/shared';
import { vnDayKey } from './time';

const DAY_MS = 86_400_000;
// Tự viết tên thứ: Intl mỗi trình duyệt viết một kiểu.
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Hạn gần: còn dưới 72 giờ và chưa qua. */
export function isDueSoon(dueAt: string, now = Date.now()): boolean {
  const left = Date.parse(dueAt) - now;
  return left >= 0 && left < 3 * DAY_MS;
}

/** Còn bao lâu, tính theo ngày Việt Nam. */
export function dueLabel(dueAt: string, now = Date.now()): string {
  if (Date.parse(dueAt) < now) return 'Đã qua';
  const days = (Date.parse(vnDayKey(dueAt)) - Date.parse(vnDayKey(now))) / DAY_MS;
  return ['Hôm nay', 'Ngày mai'][days] ?? `Còn ${days} ngày`;
}

/** Hạn chưa qua gần nhất, của mọi lớp hoặc riêng một lớp; `items` đã xếp sớm nhất trước. */
export const nearestDeadline = (items: DeadlineDto[], sectionId?: string, now = Date.now()): DeadlineDto | null =>
  items.find((d) => Date.parse(d.dueAt) >= now && (!sectionId || d.sectionId === sectionId)) ?? null;

/** Thứ và ngày theo giờ Việt Nam, để ghi vào ô ngày. */
export function dayParts(iso: string): { weekday: string; day: number } {
  const date = new Date(vnDayKey(iso));
  return { weekday: WEEKDAYS[date.getUTCDay()], day: date.getUTCDate() };
}
