'use client';

import type { ConversationDto, ListingDto, Page } from '@utt/shared';
import { MessageCircle, Pencil, RotateCcw, ShieldCheck, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { setDraft, useMe } from '@/lib/chat';
import { ListingComposer } from './ListingComposer';
import { formatVnd } from '@/lib/format';
import { formatRelative } from '@/lib/time';

const msg = (e: unknown, fallback: string) => (errorMessage(e, fallback));

export function ListingDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data: me } = useMe();
  const [l, setL] = useState<ListingDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selling, setSelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setL(await apiFetch<ListingDto>(`/market/listings/${encodeURIComponent(id)}`));
    } catch (e) {
      setError(msg(e, 'Không tải được tin này.'));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function contact() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const conv = await apiFetch<ConversationDto>(`/market/listings/${id}/contact`, { method: 'POST' });
      if (l) setDraft(conv.id, `Chào bạn, mình quan tâm "${l.title}" (${formatVnd(l.price)}). Món này còn không bạn?`);
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setNote(msg(e, 'Không mở được cuộc trò chuyện.'));
      setBusy(false);
    }
  }

  async function reopen() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      setL(await apiFetch<ListingDto>(`/market/listings/${id}/reopen`, { method: 'POST' }));
    } catch (e) {
      setNote(msg(e, 'Không mở bán lại được.'));
    } finally {
      setBusy(false);
    }
  }

  async function review(stars: number) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await apiFetch(`/market/listings/${id}/review`, { method: 'POST', body: JSON.stringify({ stars }) });
      await load();
    } catch (e) {
      setNote(msg(e, 'Không gửi được đánh giá.'));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!l) return <p className="text-muted">Đang tải...</p>;
  const isSeller = me?.id === l.seller.id;

  return (
    <article className="flex flex-col gap-3 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
      {l.photos.length > 0 && (
        <div className={`grid gap-1 overflow-hidden rounded-lg ${l.photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {l.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.id} src={p.url} alt="Ảnh sản phẩm" className={`w-full bg-canvas object-cover ${l.photos.length === 1 ? 'max-h-96' : 'aspect-square'}`} />
          ))}
        </div>
      )}
      <div className="flex items-start justify-between gap-2">
        <h1 className="text-2xl font-bold break-words text-brand">{l.title}</h1>
        {me && !isSeller && (
          <SafetyMenu className="-mt-2 -mr-2 shrink-0" targetType="LISTING" targetId={l.id} noun="tin bán" block={{ userId: l.seller.id, name: l.seller.name }} onBlocked={() => router.push('/market')} />
        )}
        {isSeller && (
          <SafetyMenu
            className="-mt-2 -mr-2 shrink-0"
            targetType="LISTING"
            targetId={l.id}
            noun="tin bán"
            report={false}
            actions={[
              { label: 'Sửa tin', icon: <Pencil size={18} aria-hidden />, onSelect: () => setEditing(true) },
              { label: 'Xóa tin', icon: <Trash2 size={18} aria-hidden />, onSelect: () => setDeleting(true) },
            ]}
          />
        )}
      </div>
      <p data-testid="price" className="text-2xl font-bold text-brand">
        {formatVnd(l.price)}
      </p>
      <p className="text-sm text-muted">
        {l.category}
        {l.course ? ` · ${l.course.code} - ${l.course.name}` : ''} · {formatRelative(l.createdAt)}
      </p>
      <p>
        Người bán:{' '}
        <Link href={`/u/${l.seller.id}`} className="font-bold text-brand underline">
          {l.seller.name}
        </Link>
        {l.seller.ratingCount > 0 && (
          <span data-testid="seller-rating" className="ml-2 text-sm text-muted">
            {(l.seller.ratingAvg ?? 0).toLocaleString('vi-VN')} sao ({l.seller.ratingCount} đánh giá)
          </span>
        )}
      </p>
      {l.description && <p className="break-words whitespace-pre-wrap text-ink">{l.description}</p>}
      {l.status === 'SOLD' && (
        <p data-testid="sold-badge" className="w-fit rounded-full border border-accent px-3 py-1 font-bold text-brand">
          Đã bán
        </p>
      )}
      {note && <ErrorNote>{note}</ErrorNote>}

      {!isSeller && l.status === 'OPEN' && (
        <p className="flex items-start gap-2 rounded-lg bg-hover p-3 text-sm text-muted">
          <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-info" />
          Hẹn gặp ở nơi đông người trong trường (thư viện, căng tin), xem kỹ hàng rồi mới trả tiền. Không chuyển khoản đặt cọc trước cho người lạ.
        </p>
      )}
      {!isSeller && (
        <button type="button" onClick={() => void contact()} disabled={busy} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent px-6 font-bold text-on-accent disabled:opacity-50">
          <MessageCircle size={20} aria-hidden />
          Nhắn người bán
        </button>
      )}
      {isSeller && l.status === 'OPEN' && (
        <button type="button" onClick={() => setSelling(true)} className="min-h-11 rounded-lg bg-accent px-6 font-bold text-on-accent">
          Đánh dấu đã bán
        </button>
      )}
      {isSeller && l.status === 'SOLD' && l.reviewStars === null && (
        <button type="button" onClick={() => void reopen()} disabled={busy} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line px-6 font-bold text-ink disabled:opacity-50">
          <RotateCcw size={18} aria-hidden />
          Mở bán lại
        </button>
      )}
      {isSeller && l.status === 'SOLD' && l.reviewStars !== null && <p>Người mua đã đánh giá bạn {l.reviewStars} sao.</p>}

      {l.canReview && (
        <div className="flex flex-col gap-1">
          <p className="font-bold">Đánh giá người bán</p>
          <div role="group" aria-label="Đánh giá người bán" className="flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} sao`} disabled={busy} onClick={() => void review(n)} className="flex h-11 w-11 items-center justify-center">
                <Star size={28} aria-hidden className="text-brand" />
              </button>
            ))}
          </div>
        </div>
      )}
      {!isSeller && l.reviewStars !== null && <p data-testid="my-review">Bạn đã đánh giá {l.reviewStars} sao.</p>}

      {isSeller && (
        <>
          <ListingComposer open={editing} listing={l} onClose={() => setEditing(false)} onCreated={setL} />
          <ConfirmDialog
            open={deleting}
            title="Xóa tin bán?"
            confirmLabel="Xóa tin"
            errorFallback="Không xóa được tin."
            onClose={() => setDeleting(false)}
            onConfirm={async () => {
              await apiFetch(`/market/listings/${l.id}`, { method: 'DELETE' });
              router.push('/market');
            }}
          >
            <p>Tin &quot;{l.title}&quot; sẽ biến mất khỏi Chợ. Không hoàn tác được.</p>
          </ConfirmDialog>
        </>
      )}
      <SellDialog open={selling} listingId={l.id} onClose={() => setSelling(false)} onDone={() => void load()} />
    </article>
  );
}

/** Chọn người mua trong số những người đã nhắn tin cho người bán (tùy chọn) rồi đánh dấu đã bán. */
function SellDialog({ open, listingId, onClose, onDone }: { open: boolean; listingId: string; onClose: () => void; onDone: () => void }) {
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
      await apiFetch(`/market/listings/${listingId}/sold`, { method: 'POST', body: JSON.stringify(buyerId ? { buyerId } : {}) });
      onDone();
      ref.current?.close();
    } catch (e) {
      setError(msg(e, 'Không đánh dấu được đã bán.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-label="Đánh dấu đã bán" onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50">
      <div className="flex flex-col gap-3">
        <p className="text-lg font-bold text-brand">Đánh dấu đã bán</p>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Người mua (tùy chọn, để họ đánh giá bạn)</span>
          <select value={buyerId} onChange={(e) => setBuyerId(e.target.value)} className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base">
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
            Chưa có ai nhắn tin cho bạn về tin này. Hãy chờ người mua nhắn qua nút "Nhắn người bán" rồi mới chọn họ ở đây.
          </p>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 rounded-lg border border-line px-4">
            Hủy
          </button>
          <button type="button" disabled={busy} onClick={() => void confirm()} className="min-h-11 rounded-lg bg-accent px-6 font-bold text-on-accent disabled:opacity-50">
            Xác nhận
          </button>
        </div>
      </div>
    </dialog>
  );
}
