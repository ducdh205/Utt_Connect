'use client';

import { DEADLINE_KIND_LABELS, type DeadlineDto } from '@utt/shared';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { DateBox } from '@/components/ui/DateBox';
import { useDeadlines } from '@/lib/deadlines';
import { dueLabel, isDueSoon, nearestDeadline } from '@/lib/due';
import { formatTimeDay } from '@/lib/time';

/** Một hạn nộp: ô ngày, tên bài, giờ và ngày, tên môn; bấm thì mở tab Hạn nộp của lớp. */
export function DeadlineRow({ d, className = '' }: { d: DeadlineDto; className?: string }) {
  return (
    <Link
      href={`/classes/${d.sectionId}?tab=deadlines`}
      className={`flex min-w-0 items-center gap-3 rounded-xl px-2 py-2 hover:bg-hover ${className}`}
    >
      <DateBox dueAt={d.dueAt} />
      <span className="flex min-w-0 flex-col text-sm text-muted">
        <span className="truncate text-base font-semibold text-ink">{d.title}</span>
        <span>{formatTimeDay(d.dueAt)}</span>
        <span className="truncate">
          {DEADLINE_KIND_LABELS[d.kind]} · {d.courseName}
        </span>
      </span>
    </Link>
  );
}

/** Hạn gần nhất ở đầu bảng tin, khi màn hình chưa đủ rộng cho cột phải. Đang tải thì giữ sẵn chỗ để không đẩy bài. */
export function NearestDeadline() {
  const { data, isPending } = useDeadlines();
  const d = nearestDeadline(data ?? []);
  if (isPending) return <Card aria-hidden className="loading sheen h-24 xl:hidden" />;
  if (!d) return null;
  return (
    <Card as="section" aria-label="Hạn gần nhất" className="flex min-h-24 flex-wrap items-center p-2 xl:hidden">
      <DeadlineRow d={d} className="flex-1 basis-40" />
      <div className="ml-auto flex shrink-0 flex-col items-end text-sm">
        <span className={`px-2 font-bold ${isDueSoon(d.dueAt) ? 'text-accent-ink' : 'text-muted'}`}>
          {dueLabel(d.dueAt)}
        </span>
        <Link href="/calendar" className="flex min-h-11 items-center px-2 text-info underline">
          Xem lịch
        </Link>
      </div>
    </Card>
  );
}
