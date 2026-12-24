import { DEADLINE_KIND_LABELS, type DeadlineDto } from '@utt/shared';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { DateBox } from '@/components/ui/DateBox';
import { dueLabel, isDueSoon } from '@/lib/due';
import { formatTimeDay } from '@/lib/time';

/** Một dòng hạn nộp: ô ngày, loại ghi bằng chữ (không chỉ bằng màu), giờ và ngày/tháng Việt Nam, còn bao lâu. */
export function DeadlineItem({ d, showClass }: { d: DeadlineDto; showClass: boolean }) {
  return (
    <Card as="li" data-testid="deadline-item" className="flex items-start gap-3 p-4">
      <DateBox dueAt={d.dueAt} />
      <div className="min-w-0 flex-1 text-sm text-muted">
        <p className="text-base font-semibold break-words text-ink">{d.title}</p>
        <p>
          {DEADLINE_KIND_LABELS[d.kind]} · {formatTimeDay(d.dueAt)}
        </p>
        <p className={`font-semibold ${isDueSoon(d.dueAt) ? 'text-accent-ink' : ''}`}>{dueLabel(d.dueAt)}</p>
        {showClass && (
          <Link
            href={`/classes/${d.sectionId}?tab=deadlines`}
            className="flex min-h-11 items-center wrap-anywhere text-info underline"
          >
            {d.courseName} · Lớp {d.sectionCode}
          </Link>
        )}
      </div>
    </Card>
  );
}
