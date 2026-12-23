'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ReportDto } from '@utt/shared';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/time';
import { reportsKey, restrictionsKey, TARGET_LABELS, buttonClass, fieldClass } from './common';
import { ReportContext } from './ReportContext';
import { RestrictForm } from './RestrictForm';
import { TargetPreview } from './TargetPreview';

export function ReportItem({ report, others }: { report: ReportDto; others: ReportDto[] }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restricting, setRestricting] = useState(false);
  const [note, setNote] = useState('');
  const canHide = report.targetType !== 'USER';

  async function act(path: string, body: object) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/moderation/reports/${report.id}/${path}`, {
        method: 'POST',
        body: JSON.stringify({ ...body, note: note.trim() || undefined }),
      });
      // Bỏ qua chỉ đóng một báo cáo: đóng nốt các báo cáo trùng để không phải bấm từng thẻ.
      if (path === 'dismiss') {
        for (const o of others)
          await apiFetch(`/moderation/reports/${o.id}/dismiss`, {
            method: 'POST',
            body: JSON.stringify({ note: note.trim() || undefined }),
          });
      }
      // Bài có thể vừa bị ẩn: lần mở bảng tin sau tải lại.
      void qc.invalidateQueries({ queryKey: ['feed'] });
      await qc.invalidateQueries({ queryKey: reportsKey });
      await qc.invalidateQueries({ queryKey: restrictionsKey });
    } catch (e) {
      setError(errorMessage(e, 'Không xử lý được báo cáo.'));
      setBusy(false);
    }
  }

  const reporters = [report, ...others];
  return (
    <li
      data-testid="report"
      className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
    >
      <p className="flex flex-wrap items-center gap-x-2">
        <span className="rounded-full border border-info px-2 text-sm text-ink">
          {TARGET_LABELS[report.targetType]}
        </span>
        {others.length > 0 && (
          <span className="rounded-full bg-accent px-2 text-sm font-bold text-on-accent">
            {reporters.length} lượt báo cáo
          </span>
        )}
        <span className="text-sm text-muted">
          {report.reporter.name} báo cáo, {formatRelative(report.createdAt)}
        </span>
      </p>
      <div>
        <span className="font-bold">Lý do: </span>
        {reporters.length === 1 ? (
          <span className="break-words whitespace-pre-wrap">{report.reason}</span>
        ) : (
          <ul className="list-disc pl-5">
            {reporters.map((r) => (
              <li key={r.id} className="break-words whitespace-pre-wrap">
                {r.reason} <span className="text-sm text-muted">({r.reporter.name})</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <TargetPreview report={report} />
      {report.targetType === 'MESSAGE' && <ReportContext reportId={report.id} onError={setError} />}
      <label className="flex flex-col gap-1">
        <span className="text-sm text-muted">Ghi chú xử lý (không bắt buộc, lưu vào lịch sử)</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          className={fieldClass}
          placeholder="Ví dụ: lừa đảo, đã nhắc nhở lần 1"
        />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <RestrictForm
        hidden={!restricting}
        canHide={canHide}
        busy={busy}
        onSubmit={(input) => void act('restrict', input)}
      />
      <div className="flex flex-wrap gap-2">
        {canHide && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('hide', {})}
            className={`${buttonClass} bg-accent text-on-accent`}
          >
            Ẩn
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          aria-expanded={restricting}
          onClick={() => setRestricting((v) => !v)}
          className={`${buttonClass} border border-brand bg-surface text-brand`}
        >
          Hạn chế
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void act('dismiss', {})}
          className={`${buttonClass} border border-line bg-surface text-ink`}
        >
          Bỏ qua
        </button>
      </div>
    </li>
  );
}
