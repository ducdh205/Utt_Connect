'use client';

import { type ReportDto } from '@utt/shared';

export function TargetPreview({ report }: { report: ReportDto }) {
  return (
    <blockquote className="rounded-lg border-l-4 border-accent bg-canvas p-3 break-words whitespace-pre-wrap text-ink">
      {report.target.hidden && (
        <span className="mb-1 inline-block rounded-full bg-brand px-2 text-sm font-semibold text-on-brand">
          Đang ẩn
        </span>
      )}
      <span data-testid="report-summary" className="block">
        {report.target.summary}
      </span>
      {report.target.authorName && (
        <span className="mt-1 block text-sm text-muted">Tác giả: {report.target.authorName}</span>
      )}
    </blockquote>
  );
}
