'use client';

import type { Page } from '@utt/shared';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

/** Chọn người mua trong số những người đã nhắn tin cho người bán (tùy chọn) rồi đánh dấu đã bán. */
export function SellDialog({
  open,
  listingId,
  onClose,
  onDone,
}: {
  open: boolean;
  listingId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [peers, setPeers] = useState<{ id: string; name: string }[]>([]);
  const [buyerId, setBuyerId] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setLoaded(false);
      apiFetch<Page<{ id: string; name: string }>>(`/market/listings/${listingId}/buyer-candidates`)
        .then((r) => setPeers(r.items))
        .catch(() => setPeers([]))
        .finally(() => setLoaded(true));
    }
    if (!open && d.open) d.close();
  }, [open, listingId]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/market/listings/${listingId}/sold`, {
        method: 'POST',
        body: JSON.stringify(buyerId ? { buyerId } : {}),
      });
      onDone();
      ref.current?.close();
    } catch (e) {
      setError(errorMessage(e, 'Không đánh dấu được đã bán.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label="Đánh dấu đã bán"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3">
        <p className="text-lg font-bold text-brand">Đánh dấu đã bán</p>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Người mua (tùy chọn, để họ đánh giá bạn)</span>
          <select
            value={buyerId}
            onChange={(e) => setBuyerId(e.target.value)}
            className="min-h-11 rounded-lg border border-field bg-surface px-3 text-base"
          >
            <option value="">Không ghi người mua</option>
            {peers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {loaded && peers.length === 0 && (
          <p data-testid="no-buyers" className="text-sm text-muted">
            Chưa có ai nhắn tin cho bạn về tin này. Hãy chờ người mua nhắn qua nút "Nhắn người bán" rồi mới chọn họ ở
            đây.
          </p>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="min-h-11 rounded-lg border border-line px-4"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm()}
            className="min-h-11 rounded-lg bg-accent px-6 font-bold text-on-accent disabled:opacity-50"
          >
            Xác nhận
          </button>
        </div>
      </div>
    </dialog>
  );
}
