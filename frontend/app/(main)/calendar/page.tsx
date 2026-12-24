'use client';

import type { DeadlineDto } from '@utt/shared';
import { DeadlineItem } from '@/components/classes/DeadlineList';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useDeadlines } from '@/lib/deadlines';
import { shortDayKey, vnWeekStart } from '@/lib/time';

/** Gom theo tuần (thứ Hai đến Chủ nhật, giờ Việt Nam); đầu vào đã sắp theo hạn. */
function groupByWeek(items: DeadlineDto[]): Map<string, DeadlineDto[]> {
  const weeks = new Map<string, DeadlineDto[]>();
  for (const d of items) {
    const start = vnWeekStart(d.dueAt);
    weeks.set(start, [...(weeks.get(start) ?? []), d]);
  }
  return weeks;
}

export default function CalendarPage() {
  const q = useDeadlines();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Lịch hạn nộp</h1>
      <LoadState q={q} label="Đang tải lịch…" message="Không tải được lịch.">
        <Card>
          <RowSkeleton />
        </Card>
      </LoadState>
      {q.data?.length === 0 && (
        <EmptyState
          title="Chưa có hạn nộp hay lịch thi nào sắp tới."
          hint="Khi giảng viên đặt hạn cho lớp, bạn thấy ở đây."
        />
      )}
      {[...groupByWeek(q.data ?? [])].map(([start, items]) => {
        const [from, to] = [shortDayKey(start), shortDayKey(start, 6)];
        return (
          <section
            key={start}
            data-testid="calendar-week"
            aria-label={`Tuần ${from} đến ${to}`}
            className="flex flex-col gap-3"
          >
            <h2 className="text-lg font-bold text-brand">
              Tuần {from} – {to}
            </h2>
            <ul className="flex flex-col gap-3">
              {items.map((d) => (
                <DeadlineItem key={d.id} d={d} showClass />
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
