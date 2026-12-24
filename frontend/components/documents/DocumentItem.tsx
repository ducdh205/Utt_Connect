'use client';

import type { DocumentDto } from '@utt/shared';
import { Download, FileText, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { formatDate } from '@/lib/time';
import { DocumentStars } from './DocumentStars';

const TYPE_LABEL: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PPTX',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
};

/** Một tài liệu trong danh sách: tên, phạm vi chia sẻ, đánh giá, nút mở và gỡ. */
export function DocumentItem({
  doc: d,
  busy,
  onRate,
  onSetVisibility,
  onRemove,
}: {
  doc: DocumentDto;
  busy: boolean;
  onRate: (stars: number) => void;
  onSetVisibility: (visibility: 'SECTION' | 'COURSE') => void;
  onRemove: () => void;
}) {
  return (
    <Card as="li" data-testid="document-item" className="flex flex-col gap-2 p-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-[44px] shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"
        >
          <FileText size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold text-ink">{d.title}</p>
          <p className="text-sm break-words text-muted">
            {TYPE_LABEL[d.mime] ?? 'Tệp'} · {d.uploader.name} · {formatDate(d.createdAt)} ·{' '}
            {d.visibility === 'COURSE' ? 'Cả môn' : 'Chỉ lớp'}
          </p>
        </div>
      </div>
      {d.canChangeVisibility && (
        <div
          role="group"
          aria-label="Phạm vi chia sẻ"
          data-testid="visibility-toggle"
          className="flex overflow-hidden rounded-lg border border-brand"
        >
          {(['SECTION', 'COURSE'] as const).map((v) => (
            <button
              key={v}
              type="button"
              disabled={busy}
              aria-pressed={d.visibility === v}
              onClick={() => onSetVisibility(v)}
              className={`min-h-11 flex-1 px-3 font-semibold disabled:opacity-60 ${d.visibility === v ? 'bg-brand text-on-brand' : 'bg-surface text-brand'}`}
            >
              {v === 'SECTION' ? 'Lớp' : 'Cả môn'}
            </button>
          ))}
        </div>
      )}
      <DocumentStars doc={d} busy={busy} onRate={onRate} />
      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/documents/${d.id}/content`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-brand px-3 font-semibold text-brand"
        >
          <Download size={20} aria-hidden />
          Mở
        </a>
        {d.canRemove && (
          <button
            type="button"
            disabled={busy}
            onClick={onRemove}
            aria-label={`Gỡ tài liệu ${d.title}`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-semibold text-ink disabled:opacity-60"
          >
            <Trash2 size={20} aria-hidden />
            Gỡ
          </button>
        )}
      </div>
    </Card>
  );
}
