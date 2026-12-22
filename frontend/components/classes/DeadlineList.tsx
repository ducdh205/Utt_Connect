import type { DeadlineDto } from '@utt/shared';
import { DEADLINE_KIND_LABELS } from '@utt/shared';
import Link from 'next/link';
import { formatTime } from '@/lib/time';

/** Một dòng hạn nộp: loại ghi bằng chữ (không chỉ bằng màu), giờ theo giờ Việt Nam. */
export function DeadlineItem({ d, showClass }: { d: DeadlineDto; showClass: boolean }) {
  return (
    <li
      data-testid="deadline-item"
      className="flex flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
    >
      <p className="flex items-center gap-2">
        <span className="rounded border border-brand px-2 text-sm font-semibold text-brand">
          {DEADLINE_KIND_LABELS[d.kind]}
        </span>
        <span className="font-semibold text-ink">{d.title}</span>
      </p>
      <p className="text-ink">Hạn: {formatTime(d.dueAt)}</p>
      {showClass && (
        <Link
          href={`/classes/${d.sectionId}?tab=deadlines`}
          className="flex min-h-11 items-center font-semibold text-brand underline"
        >
          {d.courseName} · Lớp {d.sectionCode}
        </Link>
      )}
    </li>
  );
}
