'use client';

import { useQuery } from '@tanstack/react-query';
import { type AdminStatsDto } from '@utt/shared';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';

const TILES: { key: keyof AdminStatsDto; label: string }[] = [
  { key: 'weeklyActiveUsers', label: 'Người dùng tuần này' },
  { key: 'sections', label: 'Lớp học phần' },
  { key: 'pendingReports', label: 'Báo cáo chờ xử lý' },
];

export function StatTiles() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => apiFetch<AdminStatsDto>('/admin/stats') });
  const tiles = (value: (key: keyof AdminStatsDto) => React.ReactNode) =>
    TILES.map((t) => (
      <Card key={t.key} className="flex flex-col items-center justify-between gap-1 p-3 text-center">
        {value(t.key)}
        <span className="text-sm text-muted">{t.label}</span>
      </Card>
    ));
  const grid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2';
  return (
    <>
      <LoadState compact q={q} label="Đang tải số liệu…" message="Không tải được số liệu.">
        <div className={grid}>{tiles(() => <Skeleton className="h-9 w-12" />)}</div>
      </LoadState>
      {q.data && (
        <div className={grid} data-testid="stat-tiles">
          {tiles((key) => (
            <span data-testid={`stat-${key}`} className="text-3xl font-bold text-brand">
              {q.data[key]}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
