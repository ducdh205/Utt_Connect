'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { COMMUNITY_KIND_LABELS, communityReportType, type CommunityPostDto, type ConversationDto } from '@utt/shared';
import { ArrowLeft, Bookmark, MessageCircle, Pencil, RotateCcw, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ImageGrid } from '@/components/ui/ImageGrid';
import { Denied, isDenied, LoadState } from '@/components/ui/LoadState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { suggestDraft } from '@/lib/chat';
import { communityKeys, filterUrl, listOf, noFilter, returnTo } from '@/lib/community';
import { formatRelative } from '@/lib/time';
import { CommunityFacts } from './CommunityFacts';
import { CommunityForm } from './CommunityForm';

/** Lời nhắc an toàn cho người xem. */
function tipOf({ kind, side }: CommunityPostDto): string | null {
  if (kind === 'ROOM' || kind === 'ROOMMATE') return 'Xem phòng tận nơi rồi mới đặt cọc.';
  if (kind === 'JOB') return 'Đừng nộp tiền hay giấy tờ gốc để được nhận việc.';
  if (kind === 'LOST_FOUND' && side === 'OFFER') return 'Hãy tả đặc điểm món đồ để người nhặt biết đúng là của bạn.';
  return null;
}

/** Câu soạn sẵn khi bấm Liên hệ. */
function greetingOf(p: CommunityPostDto): string {
  const about = p.title ? `"${p.title}"` : `${COMMUNITY_KIND_LABELS[p.kind]}${p.course ? ` môn ${p.course.name}` : ''}`;
  return `Chào bạn, mình nhắn về bài ${about} trong Cộng đồng.`;
}

export function CommunityDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const path = `/community/posts/${encodeURIComponent(id)}`;
  const q = useQuery({
    queryKey: communityKeys.one(id),
    queryFn: () => apiFetch<CommunityPostDto>(path),
    // Máy chủ đã từ chối (4xx) thì hỏi lại cũng vậy, chỉ bắt người dùng chờ.
    retry: (failures, e) => failures < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500),
  });
  const p = q.data;
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** Vừa chặn tác giả: lời báo đứng vào chỗ bài. */
  const [replacedBy, setReplacedBy] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: communityKeys.all });
  /** Danh sách đã nhớ còn bài không được thấy nữa: bỏ đi để tải lại từ đầu. */
  const dropLists = () => qc.removeQueries({ queryKey: communityKeys.all, type: 'inactive' });

  /** Chạy một thao tác, hỏng thì báo lý do ngay trong bài. */
  async function run(name: string, work: () => Promise<unknown>, fallback: string) {
    if (busy) return;
    setBusy(name);
    setNote(null);
    try {
      await work();
    } catch (e) {
      // Bài vừa đổi trạng thái, bị ẩn hay bị xóa ở nơi khác: tải lại để nút bấm khớp.
      if (isDenied(e) || (e instanceof ApiError && e.status === 409)) await refresh();
      setNote(errorMessage(e, fallback));
    } finally {
      setBusy(null);
    }
  }
  const change = (name: string, action: string, method: 'POST' | 'DELETE', fallback: string) =>
    void run(name, async () => (await apiFetch(`${path}/${action}`, { method }), refresh()), fallback);

  const spot = listOf(id);
  // Vừa chặn thì danh sách tải lại từ đầu, chỗ cuộn cũ không còn đúng.
  const place = replacedBy ? undefined : spot;
  const listUrl = spot?.url ?? (p ? filterUrl(noFilter(p.kind)) : '/community');
  const back = (
    <Link
      href={listUrl}
      // Có chỗ cũ thì danh sách tự cuộn về đó, router đừng cuộn lên đầu trang.
      scroll={!place}
      onNavigate={() => returnTo(place)}
      className="flex min-h-11 items-center gap-1.5 self-start font-semibold text-brand"
    >
      <ArrowLeft size={20} aria-hidden />
      Về Cộng đồng
    </Link>
  );
  if (replacedBy)
    return (
      <div className="flex flex-col gap-2">
        {back}
        <Card className="p-4 break-words text-ink">
          <p role="status">{replacedBy}</p>
        </Card>
      </div>
    );
  // Bài mất lúc đang mở cũng vậy: không để lại nút bấm được. Đang sửa dở thì chờ, để chữ đang gõ không mất theo.
  if (q.error && isDenied(q.error) && !editing) return <Denied reason={q.error.message} back={back} />;
  const state = { q, label: 'Đang tải bài đăng…', message: 'Không tải được bài này.' };
  if (!p)
    return (
      <LoadState {...state}>
        <CardSkeleton />
      </LoadState>
    );
  const tip = !p.mine && tipOf(p);
  return (
    <div className="flex flex-col gap-2">
      {back}
      <LoadState {...state} />
      <Card as="article" data-testid="community-post" className="flex flex-col gap-3 p-4">
        {p.photos.length > 0 && (
          <div className="overflow-hidden rounded-lg">
            <ImageGrid images={p.photos} alt="Ảnh trong bài đăng" />
          </div>
        )}
        <div className="flex items-start justify-between gap-2">
          <h1 className="min-w-0 text-2xl font-bold break-words text-brand">
            {p.title ?? COMMUNITY_KIND_LABELS[p.kind]}
          </h1>
          <SafetyMenu
            className="-mt-2 -mr-2 shrink-0"
            targetType={communityReportType(p.kind)}
            targetId={p.id}
            noun="bài đăng"
            report={!p.mine}
            block={p.mine ? undefined : { userId: p.author.id, name: p.author.name }}
            onBlocked={() => {
              dropLists();
              setReplacedBy(`Đã chặn ${p.author.name}. Bỏ chặn tại mục Cài đặt.`);
            }}
            actions={
              p.mine
                ? [{ label: 'Sửa bài', icon: <Pencil size={18} aria-hidden />, onSelect: () => setEditing(true) }]
                : []
            }
            remove={
              p.canRemove
                ? {
                    confirm: p.mine
                      ? 'Bài sẽ biến mất khỏi Cộng đồng. Không hoàn tác được.'
                      : `Đây là bài của ${p.author.name}. Bài sẽ biến mất với mọi người, kể cả người đăng. Việc này được ghi vào nhật ký.`,
                    onConfirm: async () => {
                      await apiFetch(path, { method: 'DELETE' });
                      dropLists();
                      router.push(listUrl);
                    },
                  }
                : undefined
            }
          />
        </div>
        {p.doneAt && (
          <p data-testid="done-badge" className="w-fit rounded-full bg-brand-soft px-3 py-1 font-bold text-brand">
            Đã xong
          </p>
        )}
        <CommunityFacts post={p} />
        <p className="break-words whitespace-pre-wrap text-ink">{p.body}</p>
        <p className="text-sm break-words text-muted">
          <Link
            href={`/u/${p.author.id}`}
            className="inline-flex min-h-11 items-center font-semibold text-brand underline"
          >
            {p.author.name}
          </Link>
          {p.title && ` · ${COMMUNITY_KIND_LABELS[p.kind]}`} · {formatRelative(p.createdAt)}
          {p.editedAt && ' · Đã chỉnh sửa'}
        </p>
        {tip && !p.doneAt && (
          <p className="flex items-start gap-2 rounded-lg bg-hover p-3 text-sm text-muted">
            <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-info" />
            {tip}
          </p>
        )}
        {note && <ErrorNote>{note}</ErrorNote>}
        {p.mine ? (
          <Button
            variant={p.doneAt ? 'outline' : 'primary'}
            busy={!!busy}
            onClick={() =>
              p.doneAt
                ? change('done', 'reopen', 'POST', 'Không mở lại được bài.')
                : change('done', 'done', 'POST', 'Không đánh dấu được.')
            }
          >
            {p.doneAt ? (
              <>
                <RotateCcw size={18} aria-hidden />
                Mở lại
              </>
            ) : (
              'Đánh dấu đã xong'
            )}
          </Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {!p.doneAt && (
              <Button
                busy={busy === 'contact'}
                busyLabel="Đang mở…"
                disabled={!!busy}
                onClick={() =>
                  void run(
                    'contact',
                    async () => {
                      const conv = await apiFetch<ConversationDto>(`${path}/contact`, { method: 'POST' });
                      suggestDraft(conv.id, greetingOf(p));
                      router.push(`/chat/${conv.id}`);
                    },
                    'Không mở được cuộc trò chuyện.',
                  )
                }
                className="flex-1"
              >
                <MessageCircle size={20} aria-hidden />
                Liên hệ
              </Button>
            )}
            <Button
              variant="outline"
              busy={busy === 'save'}
              busyLabel=""
              disabled={!!busy}
              onClick={() =>
                p.saved
                  ? change('save', 'save', 'DELETE', 'Không bỏ lưu được.')
                  : change('save', 'save', 'POST', 'Không lưu được bài.')
              }
              className="flex-1"
            >
              <Bookmark size={20} aria-hidden className={p.saved ? 'fill-current' : ''} />
              {p.saved ? 'Bỏ lưu' : 'Lưu'}
            </Button>
          </div>
        )}
      </Card>
      {editing && (
        <CommunityForm
          kind={p.kind}
          post={p}
          onClose={() => {
            setEditing(false);
            // Bài có thể đã bị ẩn trong lúc sửa.
            void q.refetch();
          }}
          onSaved={(saved) => {
            setEditing(false);
            qc.setQueryData(communityKeys.one(id), saved);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
