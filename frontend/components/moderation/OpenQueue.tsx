'use client';

import { type UseQueryResult } from '@tanstack/react-query';
import { type Page, type ReportDto } from '@utt/shared';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { errorMessage } from '@/lib/api';
import { ReportItem } from './ReportItem';

export function OpenQueue({ q }: { q: UseQueryResult<Page<ReportDto>> }) {
  if (q.isPending) return <p className="text-muted">Đang tải...</p>;
  if (q.isError) return <ErrorNote>{errorMessage(q.error, 'Không tải được hàng đợi báo cáo.')}</ErrorNote>;
  if (q.data.items.length === 0)
    return (
      <p data-testid="queue-empty" className="text-muted">
        Không có báo cáo nào đang chờ.
      </p>
    );
  // Gộp các báo cáo về cùng một nội dung: xử lý một lần là đóng hết.
  const groups = new Map<string, ReportDto[]>();
  for (const r of q.data.items) {
    const k = `${r.targetType}:${r.targetId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <ul className="flex flex-col gap-3">
      {[...groups.values()].map((rs) => (
        <ReportItem key={rs[0].id} report={rs[0]} others={rs.slice(1)} />
      ))}
    </ul>
  );
}
