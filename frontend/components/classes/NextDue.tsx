import type { UseQueryResult } from '@tanstack/react-query';
import type { DeadlineDto } from '@utt/shared';
import { DateBox } from '@/components/ui/DateBox';
import { loadFailed } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { dueLabel, isDueSoon, nearestDeadline } from '@/lib/due';
import { formatTimeDay } from '@/lib/time';

/** Hạn gần nhất của một lớp: ô ngày, tên, giờ và còn bao lâu. */
export function NextDue({ q, sectionId }: { q: UseQueryResult<DeadlineDto[]>; sectionId: string }) {
  if (loadFailed(q)) return <p className="text-muted">Chưa tải được hạn nộp</p>;
  if (!q.data)
    return (
      <div className="flex-1">
        <TextSkeleton lines={2} />
      </div>
    );
  const d = nearestDeadline(q.data, sectionId);
  if (!d) return <p className="text-muted">Chưa có hạn nộp</p>;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <DateBox dueAt={d.dueAt} />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 leading-snug font-semibold break-words text-ink">{d.title}</p>
        <p className="text-sm text-muted">
          {formatTimeDay(d.dueAt)} ·{' '}
          <span className={isDueSoon(d.dueAt) ? 'font-bold text-accent-ink' : ''}>{dueLabel(d.dueAt)}</span>
        </p>
      </div>
    </div>
  );
}
