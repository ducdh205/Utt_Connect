'use client';

import type { DocumentDto } from '@utt/shared';
import { Download, FileText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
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

/** Một tài liệu trong danh sách: tên, phạm vi chia sẻ, đánh giá, nút mở và gỡ. Lỗi hiện ngay trong thẻ. */
export function DocumentItem({
  doc: d,
  onChanged,
  onRemove,
}: {
  doc: DocumentDto;
  /** Tải lại danh sách sau khi đổi. */
  onChanged: () => Promise<void>;
  onRemove: () => void;
}) {
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(path: string, method: string, body: object, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/documents/${d.id}${path}`, { method, body: JSON.stringify(body) });
      await onChanged();
    } catch (e) {
      setError(errorMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  }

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
              aria-disabled={busy}
              aria-pressed={d.visibility === v}
              onClick={() => {
                if (d.visibility !== v)
                  void change('', 'PATCH', { visibility: v }, 'Không đổi được phạm vi chia sẻ.');
              }}
              className={`min-h-11 flex-1 px-3 font-semibold aria-disabled:opacity-60 ${d.visibility === v ? 'bg-brand text-on-brand' : 'bg-surface text-brand'}`}
            >
              {v === 'SECTION' ? 'Lớp' : 'Cả môn'}
            </button>
          ))}
        </div>
      )}
      <DocumentStars
        doc={d}
        busy={busy}
        // Không ai tự chấm tài liệu của mình.
        onRate={
          me && me.id !== d.uploader.id
            ? (stars) => void change('/rating', 'PUT', { stars }, 'Không gửi được đánh giá.')
            : undefined
        }
      />
      {error && <ErrorNote>{error}</ErrorNote>}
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
            onClick={onRemove}
            aria-label={`Gỡ tài liệu ${d.title}`}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 font-semibold text-ink"
          >
            <Trash2 size={20} aria-hidden />
            Gỡ
          </button>
        )}
      </div>
    </Card>
  );
}
