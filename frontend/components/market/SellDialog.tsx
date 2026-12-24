'use client';

import { useQuery } from '@tanstack/react-query';
import type { Page } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadError } from '@/components/ui/LoadError';
import { loadFailed } from '@/components/ui/LoadState';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';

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
  const q = useQuery({
    queryKey: ['market', 'buyers', listingId],
    queryFn: () => apiFetch<Page<{ id: string; name: string }>>(`/market/listings/${listingId}/buyer-candidates`),
    enabled: open,
  });
  const peers = q.data?.items ?? [];
  const [buyerId, setBuyerId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open, () => setError(null));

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
    <dialog ref={ref} aria-label="Đánh dấu đã bán" onClose={onClose} className="modal">
      <div className="flex flex-col gap-3">
        <p className="text-lg font-bold text-brand">Đánh dấu đã bán</p>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Người mua (tùy chọn, để họ đánh giá bạn)</span>
          <select
            value={buyerId}
            onChange={(e) => setBuyerId(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base"
          >
            <option value="">Không ghi người mua</option>
            {peers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {loadFailed(q) && (
          <LoadError
            compact
            message="Không tải được danh sách người đã nhắn."
            onRetry={() => void q.refetch()}
            retrying={q.isFetching}
          />
        )}
        {q.data && peers.length === 0 && (
          <p data-testid="no-buyers" className="text-sm text-muted">
            Chưa có ai nhắn tin cho bạn về tin này. Hãy chờ người mua nhắn qua nút "Nhắn người bán" rồi mới chọn họ ở
            đây.
          </p>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => ref.current?.close()}>
            Hủy
          </Button>
          <Button busy={busy} onClick={() => void confirm()}>
            Xác nhận
          </Button>
        </div>
      </div>
    </dialog>
  );
}
