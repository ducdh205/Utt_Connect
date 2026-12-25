'use client';

import { REPORT_REASON_MAX, type ReportTargetType } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';
import { notifyDone } from '@/lib/notice';

export function ReportDialog({
  open,
  targetType,
  targetId,
  noun,
  onClose,
}: {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  noun: string;
  onClose: () => void;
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
      notifyDone('Đã gửi báo cáo. Cảm ơn bạn.');
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không gửi được báo cáo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-label={`Báo cáo ${noun}`} onClose={onClose} className="modal">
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
          <Button variant="outline" disabled={busy} onClick={onClose} className="flex-1">
            Hủy
          </Button>
          <Button type="submit" busy={busy} busyLabel="Đang gửi…" disabled={!reason.trim()} className="flex-1">
            Gửi báo cáo
          </Button>
        </div>
      </form>
    </dialog>
  );
}
