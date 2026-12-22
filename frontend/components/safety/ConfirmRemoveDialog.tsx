'use client';

import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

export function ConfirmRemoveDialog({
  open,
  noun,
  confirm,
  onClose,
  onConfirm,
}: {
  open: boolean;
  noun: string;
  confirm: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open, () => setError(null));

  async function run() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(errorMessage(err, `Không xóa được ${noun}.`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label={`Xóa ${noun}`}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Xóa {noun}?</h2>
        <p>{confirm}</p>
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
            type="button"
            disabled={busy}
            onClick={() => void run()}
            className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            Xóa
          </button>
        </div>
      </div>
    </dialog>
  );
}
