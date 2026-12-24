'use client';

import { type UseQueryResult } from '@tanstack/react-query';
import { type Page, type ReportDto } from '@utt/shared';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { intoView } from '@/lib/focus';
import { targetKey } from './common';
import { ReportItem } from './ReportItem';

export function OpenQueue({ q }: { q: UseQueryResult<Page<ReportDto>> }) {
  const [taken, setTaken] = useState<string | null>(null);
  // Gộp các báo cáo về cùng một nội dung: xử lý một lần là đóng hết.
  const groups = new Map<string, ReportDto[]>();
  for (const r of q.data?.items ?? []) groups.set(targetKey(r), [...(groups.get(targetKey(r)) ?? []), r]);
  return (
    <>
      <LoadState compact q={q} label="Đang tải hàng đợi…" message="Không tải được hàng đợi báo cáo.">
        <PostSkeleton />
      </LoadState>
      {taken && (
        <div ref={intoView} className="scroll-my-24">
          <ErrorNote>{taken}</ErrorNote>
        </div>
      )}
      {q.data && groups.size === 0 && (
        <Card data-testid="queue-empty" className="p-4 text-muted">
          Không có báo cáo nào đang chờ.
        </Card>
      )}
      {/* Khóa theo nội dung bị báo cáo: có báo cáo mới về cùng bài thì ghi chú đang gõ vẫn còn. */}
      <ul className="flex flex-col gap-3">
        {[...groups].map(([key, rs]) => (
          <ReportItem key={key} report={rs[0]} others={rs.slice(1)} onTaken={setTaken} />
        ))}
      </ul>
    </>
  );
}
