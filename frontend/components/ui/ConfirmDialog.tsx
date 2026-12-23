'use client';

import { useState } from 'react';
import { errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';
import { ErrorNote } from './ErrorNote';

/** Hộp xác nhận trước thao tác khó hoàn tác. Lỗi của `onConfirm` hiện ngay trong hộp, hộp chỉ đóng khi thành công. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  confirmDisabled = false,
  errorFallback,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  /** Khóa nút xác nhận khi chưa đủ điều kiện (vd. chưa gõ đúng tên). */
  confirmDisabled?: boolean;
  errorFallback: string;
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
      setError(errorMessage(err, errorFallback));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold break-words text-brand">{title}</h2>
        <div className="flex flex-col gap-2">{children}</div>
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
            disabled={busy || confirmDisabled}
            onClick={() => void run()}
            className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            {busy ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
