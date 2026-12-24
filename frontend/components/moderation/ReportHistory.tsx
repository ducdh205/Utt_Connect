'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type Page, type ReportDto, type ReportTargetType } from '@utt/shared';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { formatRelative } from '@/lib/time';
import { reportsKey, TARGET_LABELS } from './common';
import { TargetPreview } from './TargetPreview';

/** Loại nội dung khôi phục được (tài liệu đã gỡ thì mất phần chỉ mục của trợ lý nên không bỏ ẩn). */
const UNHIDABLE = new Set<ReportTargetType>([
  'POST',
  'COMMENT',
  'MESSAGE',
  'LISTING',
  'STUDY_POST',
  'CLASSIFIED',
  'QUESTION',
  'ANSWER',
  'COURSE_REVIEW',
  'GROUP',
]);

const STATUS_LABEL: Record<string, string> = { RESOLVED: 'Đã xử lý', DISMISSED: 'Đã bỏ qua' };

export function ReportHistory() {
  const qc = useQueryClient();
  const [unhiding, setUnhiding] = useState<ReportDto | null>(null);
  const q = useQuery({
    queryKey: [...reportsKey, 'DONE'],
    queryFn: async () => {
      const [resolved, dismissed] = await Promise.all([
        apiFetch<Page<ReportDto>>('/moderation/reports?status=RESOLVED&limit=50'),
        apiFetch<Page<ReportDto>>('/moderation/reports?status=DISMISSED&limit=50'),
      ]);
      return [...resolved.items, ...dismissed.items].sort((a, b) =>
        (b.resolvedAt ?? '').localeCompare(a.resolvedAt ?? ''),
      );
    },
  });
  return (
    <>
      <LoadState compact q={q} label="Đang tải lịch sử xử lý…" message="Không tải được lịch sử xử lý.">
        <PostSkeleton />
      </LoadState>
      {q.data?.length === 0 && <Card className="p-4 text-muted">Chưa xử lý báo cáo nào.</Card>}
      <ul className="flex flex-col gap-3">
        {q.data?.map((r) => (
          <Card as="li" key={r.id} data-testid="report-done" className="flex flex-col gap-2 p-4">
            <p className="flex flex-wrap items-center gap-x-2">
              <span className="rounded-full border border-info px-2 text-sm text-ink">
                {TARGET_LABELS[r.targetType]}
              </span>
              <span className="text-sm font-semibold text-brand">{STATUS_LABEL[r.status] ?? r.status}</span>
              {r.resolvedAt && <span className="text-sm text-muted">{formatRelative(r.resolvedAt)}</span>}
            </p>
            <p className="text-sm break-words text-muted">
              {r.reporter.name} báo cáo: {r.reason}
            </p>
            <TargetPreview report={r} />
            {r.note && <p className="text-sm break-words">Ghi chú: {r.note}</p>}
            {r.status === 'RESOLVED' && r.target.hidden && UNHIDABLE.has(r.targetType) && (
              <Button variant="outline" className="self-start" onClick={() => setUnhiding(r)}>
                Bỏ ẩn
              </Button>
            )}
          </Card>
        ))}
      </ul>
      <ConfirmDialog
        open={unhiding !== null}
        title="Bỏ ẩn nội dung?"
        confirmLabel="Bỏ ẩn"
        errorFallback="Không bỏ ẩn được nội dung."
        onClose={() => setUnhiding(null)}
        onConfirm={async () => {
          if (!unhiding) return;
          await apiFetch(`/moderation/reports/${unhiding.id}/unhide`, {
            method: 'POST',
            body: JSON.stringify({ note: 'Bỏ ẩn: ẩn nhầm' }),
          });
          void qc.invalidateQueries({ queryKey: ['feed'] });
          await qc.invalidateQueries({ queryKey: reportsKey });
        }}
      >
        <p>
          Nội dung sẽ hiện lại với mọi người và báo cáo chuyển sang &quot;Đã bỏ qua&quot;. Hạn chế đã áp cho tác giả
          (nếu có) không tự gỡ.
        </p>
      </ConfirmDialog>
    </>
  );
}
