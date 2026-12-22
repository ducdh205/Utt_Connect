'use client';

import { useQuery } from '@tanstack/react-query';
import type { DeadlineDto } from '@utt/shared';
import { DeadlineItem } from '@/components/classes/DeadlineList';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatDayHeading, shortDayKey, vnDayKey, vnWeekStart } from '@/lib/time';

interface Day {
  key: string;
  heading: string;
  items: DeadlineDto[];
}
interface Week {
  start: string;
  days: Day[];
}

/** Gom theo tuần (thứ Hai đến Chủ nhật), trong tuần gom theo ngày; mọi thứ theo giờ Việt Nam, đầu vào đã sắp theo hạn. */
function groupByWeek(items: DeadlineDto[]): Week[] {
  const weeks: Week[] = [];
  for (const d of items) {
    const start = vnWeekStart(d.dueAt);
    let week = weeks.find((w) => w.start === start);
    if (!week) weeks.push((week = { start, days: [] }));
    const key = vnDayKey(d.dueAt);
    let day = week.days.find((x) => x.key === key);
    if (!day) week.days.push((day = { key, heading: formatDayHeading(d.dueAt), items: [] }));
    day.items.push(d);
  }
  return weeks;
}

export default function CalendarPage() {
  const { data, error, isLoading } = useQuery({
    queryKey: ['deadlines', 'mine'],
    queryFn: () => apiFetch<{ items: DeadlineDto[] }>('/deadlines').then((r) => r.items),
  });
  const weeks = groupByWeek(data ?? []);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Lịch hạn nộp</h1>
      {isLoading && <p className="text-muted">Đang tải...</p>}
      {error && <ErrorNote>{errorMessage(error, 'Không tải được lịch.')}</ErrorNote>}
      {data && data.length === 0 && <p className="text-muted">Chưa có hạn nộp hay lịch thi nào sắp tới.</p>}
      {weeks.map((w) => (
        <section
          key={w.start}
          data-testid="calendar-week"
          aria-label={`Tuần ${shortDayKey(w.start)} đến ${shortDayKey(w.start, 6)}`}
          className="flex flex-col gap-3"
        >
          <h2 className="text-lg font-bold text-brand">
            Tuần {shortDayKey(w.start)} – {shortDayKey(w.start, 6)}
          </h2>
          {w.days.map((day) => (
            <div key={day.key} className="flex flex-col gap-2">
              <h3 className="font-semibold text-ink">{day.heading}</h3>
              <ul className="flex flex-col gap-2">
                {day.items.map((d) => (
                  <DeadlineItem key={d.id} d={d} showClass />
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </section>
  );
}
