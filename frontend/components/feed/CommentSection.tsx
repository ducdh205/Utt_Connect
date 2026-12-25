'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, type CommentDto, type Page } from '@utt/shared';
import { SendHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useAutoHeight } from '@/lib/auto-height';
import { useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

/** Bình luận hiện ngay dưới bài: danh sách (cũ → mới, tải thêm) và ô viết bình luận bo tròn. */
export function CommentSection({
  postId,
  onCommented,
  onError = errorMessage,
  autoFocus,
  readOnly,
  draftOnly,
  managed,
}: {
  postId: string;
  onCommented: () => void;
  /** Câu báo khi gửi hỏng; bài tải lại quyền trong đó nếu cần. */
  onError?: (e: unknown, fallback: string) => string | Promise<string>;
  autoFocus?: boolean;
  /** Chỉ đọc: người ngoài xem bài của nhóm công khai. */
  readOnly?: boolean;
  /** Bài không còn được xem: chỉ còn chữ đang gõ dở, chưa gõ gì thì không hiện gì. */
  draftOnly?: boolean;
  /** Bài nằm trong nhóm người xem quản lý. */
  managed?: boolean;
}) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useAutoHeight(input, text);

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const q = useInfiniteQuery({
    queryKey: ['comments', postId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      apiFetch<Page<CommentDto>>(`/posts/${postId}/comments?limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  /** Không còn được xem thì ẩn hết, trừ chữ đang viết dở. */
  const denied = draftOnly || isDenied(q.error);
  const comments = (!denied && q.data?.pages.flatMap((p) => p.items)) || [];

  // Tải lại được thì lời báo lần gửi hỏng không còn đúng nữa.
  const [loadedAt, setLoadedAt] = useState(q.dataUpdatedAt);
  if (loadedAt !== q.dataUpdatedAt) {
    setLoadedAt(q.dataUpdatedAt);
    setError(null);
  }

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch<CommentDto>(`/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ body: text }) });
      setText('');
      onCommented();
      await qc.resetQueries({ queryKey: ['comments', postId] });
    } catch (err) {
      setError(await onError(err, 'Không gửi được bình luận.'));
    } finally {
      setBusy(false);
    }
  }

  if (draftOnly && !text) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-line px-4 pt-2 pb-3 first:border-t-0">
      {!draftOnly && (
        <LoadState q={q} label="Đang tải bình luận…" message="Không tải được bình luận.">
          <RowSkeleton rows={2} />
        </LoadState>
      )}
      <ul className="flex flex-col gap-2" aria-label="Bình luận">
        {readOnly && q.data && !denied && comments.length === 0 && (
          <li className="text-sm text-muted">Chưa có bình luận nào.</li>
        )}
        {comments.map((c) => (
          <li key={c.id} data-testid="comment" className="flex items-start gap-2">
            <Link href={`/u/${c.author.id}`} aria-label={c.author.name}>
              <Avatar name={c.author.name} id={c.author.id} src={c.author.avatarUrl} size="sm" />
            </Link>
            <div className="flex min-w-0 flex-col">
              <div className="flex items-start gap-1">
                <div className="min-w-0 rounded-2xl bg-hover px-3 py-2">
                  <Link href={`/u/${c.author.id}`} className="block text-sm font-semibold text-ink hover:underline">
                    {c.author.name}
                  </Link>
                  <p className="break-words whitespace-pre-wrap text-ink">{c.body}</p>
                </div>
                {me && me.id !== c.author.id && (
                  <SafetyMenu
                    targetType="COMMENT"
                    targetId={c.id}
                    noun="bình luận"
                    block={{ userId: c.author.id, name: c.author.name, managed }}
                  />
                )}
              </div>
              <span className="px-3 text-xs text-muted">{formatRelative(c.createdAt)}</span>
            </div>
          </li>
        ))}
        {q.hasNextPage && !denied && (
          <li>
            <button
              type="button"
              onClick={() => void q.fetchNextPage()}
              disabled={q.isFetchingNextPage}
              className="min-h-11 text-sm font-semibold text-muted hover:underline"
            >
              Xem thêm bình luận
            </button>
          </li>
        )}
      </ul>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!readOnly && (!denied || text) && (
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-start gap-2">
          {me && <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="sm" />}
          {/* Chữ phóng to: ô nhập xuống dưới ảnh đại diện, nút gửi xuống dưới ô nhập, để ô nhập luôn đủ rộng. */}
          <div className="flex min-w-0 flex-1 basis-52 flex-wrap items-end justify-end rounded-[20px] bg-hover pr-1 focus-within:ring-2 focus-within:ring-info">
            <textarea
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 1024px)').matches) {
                  e.preventDefault();
                  void submit();
                }
              }}
              maxLength={COMMENT_BODY_MAX}
              rows={1}
              aria-label="Viết bình luận"
              placeholder="Viết bình luận..."
              className="max-h-40 min-h-11 min-w-0 flex-1 basis-40 resize-none bg-transparent px-3 py-2 text-base text-ink placeholder-shown:overflow-hidden placeholder-shown:whitespace-nowrap focus:outline-none focus-visible:outline-none"
            />
            <button
              type="submit"
              aria-label="Gửi bình luận"
              aria-disabled={busy || !text.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand aria-disabled:text-muted aria-disabled:opacity-60"
            >
              <SendHorizontal size={20} aria-hidden />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
