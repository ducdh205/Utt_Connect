'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_BODY_MAX, type CommentDto, type Page, type PostDto } from '@utt/shared';
import { Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

/** Bình luận của một bài, mở trong bảng trượt từ dưới lên (dialog gốc). */
export function CommentsSheet({ post, onClose, onCommented }: { post: PostDto | null; onClose: () => void; onCommented: (postId: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const postId = post?.id;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (post && !d.open) d.showModal();
    if (!post && d.open) d.close();
  }, [post]);

  useEffect(() => {
    setText('');
    setError(null);
  }, [postId]);

  const q = useInfiniteQuery({
    queryKey: ['comments', postId],
    enabled: !!postId,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiFetch<Page<CommentDto>>(`/posts/${postId}/comments?limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const comments = q.data?.pages.flatMap((p) => p.items) ?? [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!postId || busy || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch<CommentDto>(`/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ body: text }) });
      setText('');
      onCommented(postId);
      await qc.resetQueries({ queryKey: ['comments', postId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không gửi được bình luận.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label="Bình luận"
      onClose={onClose}
      className="m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-ink/50 lg:m-auto lg:max-w-md lg:rounded-2xl"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between border-b border-line pl-4">
          <p className="text-lg font-bold text-brand">Bình luận</p>
          <button type="button" aria-label="Đóng" onClick={() => ref.current?.close()} className="flex h-11 w-11 items-center justify-center">
            <X size={22} aria-hidden />
          </button>
        </div>
        <ul className="flex min-h-24 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {q.isPending && <li className="text-muted">Đang tải...</li>}
          {q.isError && <li><ErrorNote>Không tải được bình luận.</ErrorNote></li>}
          {q.isSuccess && comments.length === 0 && <li className="text-muted">Chưa có bình luận nào.</li>}
          {comments.map((c) => (
            <li key={c.id} data-testid="comment">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-baseline gap-2">
                  <span className="font-bold text-ink">{c.author.name}</span>
                  <span className="text-sm text-muted">{formatRelative(c.createdAt)}</span>
                </p>
                {me && me.id !== c.author.id && (
                  <SafetyMenu
                    targetType="COMMENT"
                    targetId={c.id}
                    noun="bình luận"
                    block={{ userId: c.author.id, name: c.author.name }}
                    onBlocked={() => void qc.resetQueries({ queryKey: ['comments', postId] })}
                  />
                )}
              </div>
              <p className="break-words whitespace-pre-wrap text-base text-ink">{c.body}</p>
            </li>
          ))}
          {q.hasNextPage && (
            <li>
              <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage} className="min-h-11 font-bold text-brand underline">
                Xem thêm bình luận
              </button>
            </li>
          )}
        </ul>
        {error && <div className="px-4"><ErrorNote>{error}</ErrorNote></div>}
        <form onSubmit={(e) => void submit(e)} className="flex items-end gap-1 border-t border-line p-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={COMMENT_BODY_MAX}
            rows={1}
            aria-label="Viết bình luận"
            placeholder="Viết bình luận..."
            className="min-h-11 flex-1 resize-none rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
          />
          <button type="submit" aria-label="Gửi bình luận" disabled={busy || !text.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent text-brand disabled:opacity-50">
            <Send size={20} aria-hidden />
          </button>
        </form>
      </div>
    </dialog>
  );
}
