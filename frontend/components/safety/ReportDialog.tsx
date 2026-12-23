'use client';

import { REPORT_REASON_MAX, type ReportTargetType } from '@utt/shared';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

export function ReportDialog({
  open,
  targetType,
  targetId,
  noun,
  onClose,
  onSent,
}: {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  noun: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open, () => {
    setReason('');
    setError(null);
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId, reason: reason.trim() }),
      });
      onSent();
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được báo cáo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label={`Báo cáo ${noun}`}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <h2 className="text-lg font-bold break-words text-brand">Báo cáo {noun}</h2>
        <label className="flex flex-col gap-1">
          <span>Lý do báo cáo</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={REPORT_REASON_MAX}
            rows={4}
            required
            className="rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
          />
          <span className="text-sm text-muted">
            {reason.length}/{REPORT_REASON_MAX}
          </span>
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 flex-1 rounded-lg border border-brand bg-surface px-4 font-bold text-brand"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy || !reason.trim()}
            className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            Gửi báo cáo
          </button>
        </div>
      </form>
    </dialog>
  );
}
