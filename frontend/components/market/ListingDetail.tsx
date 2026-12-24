'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConversationDto, ListingDto } from '@utt/shared';
import { ArrowLeft, MessageCircle, Pencil, RotateCcw, ShieldCheck, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { getDraft, saveDraft, useMe } from '@/lib/chat';
import { ListingComposer } from './ListingComposer';
import { formatVnd } from '@/lib/format';
import { formatRelative } from '@/lib/time';
import { SellDialog } from './SellDialog';

/** Câu chào điền sẵn mà người mua chưa sửa chữ nào. */
const GREETING = /^Chào bạn, mình quan tâm ".*" \(.*\)\. Món này còn không bạn\?$/;

export function ListingDetail({ id }: { id: string }) {
  const router = useRouter();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['market', 'one', id],
    queryFn: () => apiFetch<ListingDto>(`/market/listings/${encodeURIComponent(id)}`),
  });
  const l = q.data;
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selling, setSelling] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ['market'] });

  async function contact() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const conv = await apiFetch<ConversationDto>(`/market/listings/${id}/contact`, { method: 'POST' });
      const text = l && `Chào bạn, mình quan tâm "${l.title}" (${formatVnd(l.price)}). Món này còn không bạn?`;
      const typed = getDraft(conv.id).text;
      if (text && (!typed.trim() || GREETING.test(typed))) saveDraft(conv.id, { text });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setNote(errorMessage(e, 'Không mở được cuộc trò chuyện.'));
      setBusy(false);
    }
  }

  async function reopen() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await apiFetch(`/market/listings/${id}/reopen`, { method: 'POST' });
      await refresh();
    } catch (e) {
      setNote(errorMessage(e, 'Không mở bán lại được.'));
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
      await refresh();
    } catch (e) {
      setNote(errorMessage(e, 'Không gửi được đánh giá.'));
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link href="/market" className="flex min-h-11 items-center gap-1.5 self-start font-semibold text-brand">
      <ArrowLeft size={20} aria-hidden />
      Về Chợ
    </Link>
  );
  if (!l)
    return (
      <LoadState q={q} label="Đang tải tin bán…" message="Không tải được tin này." back={back}>
        <CardSkeleton />
      </LoadState>
    );
  const isSeller = me?.id === l.seller.id;

  return (
    <div className="flex flex-col gap-2">
      {back}
      <LoadState q={q} label="Đang tải tin bán…" message="Không tải được tin này." />
      <Card as="article" className="flex flex-col gap-3 p-4">
      {l.photos.length > 0 && (
        <div
          className={`grid gap-1 overflow-hidden rounded-lg ${l.photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}
        >
          {l.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={p.id}
              src={p.url}
              alt="Ảnh sản phẩm"
              className={`w-full bg-canvas object-cover ${l.photos.length === 1 ? 'max-h-96' : 'aspect-square'}`}
            />
          ))}
        </div>
      )}
      <div className="flex items-start justify-between gap-2">
        <h1 className="min-w-0 text-2xl font-bold break-words text-brand">{l.title}</h1>
        {me && !isSeller && (
          <SafetyMenu
            className="-mt-2 -mr-2 shrink-0"
            targetType="LISTING"
            targetId={l.id}
            noun="tin bán"
            block={{ userId: l.seller.id, name: l.seller.name }}
            onBlocked={() => router.push('/market')}
          />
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
        <p data-testid="sold-badge" className="w-fit rounded-full bg-brand-soft px-3 py-1 font-bold text-brand">
          Đã bán
        </p>
      )}
      {note && <ErrorNote>{note}</ErrorNote>}

      {!isSeller && l.status === 'OPEN' && (
        <>
          <p className="flex items-start gap-2 rounded-lg bg-hover p-3 text-sm text-muted">
            <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-info" />
            Hẹn gặp ở nơi đông người trong trường (thư viện, căng tin), xem kỹ hàng rồi mới trả tiền. Không chuyển khoản
            đặt cọc trước cho người lạ.
          </p>
          <Button disabled={busy} onClick={() => void contact()}>
            <MessageCircle size={20} aria-hidden />
            Nhắn người bán
          </Button>
        </>
      )}
      {isSeller && l.status === 'OPEN' && <Button onClick={() => setSelling(true)}>Đánh dấu đã bán</Button>}
      {isSeller && l.status === 'SOLD' && l.reviewStars === null && (
        <Button variant="outline" busy={busy} onClick={() => void reopen()}>
          <RotateCcw size={18} aria-hidden />
          Mở bán lại
        </Button>
      )}
      {isSeller && l.status === 'SOLD' && l.reviewStars !== null && (
        <p>Người mua đã đánh giá bạn {l.reviewStars} sao.</p>
      )}

      {l.canReview && (
        <div className="flex flex-col gap-1">
          <p className="font-bold">Đánh giá người bán</p>
          <div role="group" aria-label="Đánh giá người bán" className="flex flex-wrap">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} sao`}
                aria-disabled={busy}
                onClick={() => void review(n)}
                className="flex size-[44px] items-center justify-center"
              >
                <Star size={28} aria-hidden className="text-brand" />
              </button>
            ))}
          </div>
        </div>
      )}
      {!isSeller && l.reviewStars !== null && <p data-testid="my-review">Bạn đã đánh giá {l.reviewStars} sao.</p>}

      {isSeller && (
        <>
          <ListingComposer open={editing} listing={l} onClose={() => setEditing(false)} onCreated={() => void refresh()} />
          <ConfirmDialog
            open={deleting}
            title="Xóa tin bán?"
            confirmLabel="Xóa tin"
            errorFallback="Không xóa được tin."
            onClose={() => setDeleting(false)}
            onConfirm={async () => {
              await apiFetch(`/market/listings/${l.id}`, { method: 'DELETE' });
              // Danh sách đã nhớ còn tin này: bỏ đi để Chợ tải lại từ đầu.
              qc.removeQueries({ queryKey: ['market'], type: 'inactive' });
              router.push('/market');
            }}
          >
            <p>Tin &quot;{l.title}&quot; sẽ biến mất khỏi Chợ. Không hoàn tác được.</p>
          </ConfirmDialog>
        </>
      )}
      <SellDialog open={selling} listingId={l.id} onClose={() => setSelling(false)} onDone={() => void refresh()} />
      </Card>
    </div>
  );
}
