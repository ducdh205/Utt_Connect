'use client';

import { useQuery } from '@tanstack/react-query';
import { type AdminStatsDto } from '@utt/shared';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

export function StatTiles() {
  const q = useQuery({ queryKey: ['admin-stats'], queryFn: () => apiFetch<AdminStatsDto>('/admin/stats') });
  const tiles: { key: keyof AdminStatsDto; label: string }[] = [
    { key: 'weeklyActiveUsers', label: 'Người dùng tuần này' },
    { key: 'sections', label: 'Lớp học phần' },
    { key: 'pendingReports', label: 'Báo cáo chờ xử lý' },
  ];
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được số liệu.')}</ErrorNote>;
  return (
    <div className="grid grid-cols-3 gap-2" data-testid="stat-tiles">
      {tiles.map((t) => (
        <div
          key={t.key}
          data-testid={`stat-${t.key}`}
          className="flex flex-col items-center justify-between gap-1 rounded-2xl bg-surface p-3 text-center"
        >
          <span className="text-3xl font-bold text-brand">{q.data ? q.data[t.key] : '–'}</span>
          <span className="text-sm text-muted">{t.label}</span>
        </div>
      ))}
    </div>
  );
}
