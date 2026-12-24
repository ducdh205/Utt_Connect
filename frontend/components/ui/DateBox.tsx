import { dayParts, isDueSoon } from '@/lib/due';
import { formatDayHeading } from '@/lib/time';

/** Ô thứ và ngày của một hạn nộp, dưới 3 ngày thì màu cam. Luôn đặt cạnh dòng chữ có giờ và tháng. */
export function DateBox({ dueAt }: { dueAt: string }) {
  const { weekday, day } = dayParts(dueAt);
  const [box, head] = isDueSoon(dueAt)
    ? ['bg-accent-soft text-accent-ink', 'bg-accent text-on-accent']
    : ['bg-brand-soft text-brand', 'bg-brand text-on-brand'];
  return (
    <span
      data-testid="date-box"
      className={`block w-12 shrink-0 overflow-hidden rounded-[10px] pb-1 text-center leading-[1.15] ${box}`}
    >
      <span className="sr-only">{formatDayHeading(dueAt)}</span>
      <span aria-hidden className={`mb-[3px] block py-0.5 text-xs font-bold ${head}`}>
        {weekday}
      </span>
      <span aria-hidden className="block text-xl leading-[1.15] font-extrabold">
        {day}
      </span>
    </span>
  );
}
