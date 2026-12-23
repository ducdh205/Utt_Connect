'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { type ClassifiedDto, type ConversationDto, type Page, type StudyPostDto } from '@utt/shared';
import { MessageCircle, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { formatRelative } from '@/lib/time';
import type { ComposerKind } from './PostComposer';

export type Tab = { id: string; label: string } & ComposerKind;

type Item = StudyPostDto | ClassifiedDto;

export function CommunityList({ tab }: { tab: Tab }) {
  const qc = useQueryClient();
  const router = useRouter();
  const sentinel = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const base = tab.type === 'study' ? '/community/study-posts' : '/community/classifieds';

  const q = useInfiniteQuery({
    queryKey: ['community', tab.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: '20', kind: tab.kind });
      if (pageParam) p.set('cursor', pageParam);
      return apiFetch<Page<Item>>(`${base}?${p}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  async function contact(id: string) {
    setNotice(null);
    try {
      const conv = await apiFetch<ConversationDto>(`${base}/${id}/contact`, { method: 'POST' });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setNotice(errorMessage(e, 'Không mở được cuộc trò chuyện.'));
    }
  }

  async function remove() {
    await apiFetch(`${base}/${confirmId}`, { method: 'DELETE' });
    await qc.invalidateQueries({ queryKey: ['community', tab.id] });
  }

  return (
    <>
      {notice && <ErrorNote>{notice}</ErrorNote>}
      {q.isPending && <p className="text-muted">Đang tải...</p>}
      {q.isError && <ErrorNote>Không tải được danh sách. Hãy thử lại sau.</ErrorNote>}
      {q.isSuccess && items.length === 0 && <p className="text-muted">Chưa có bài nào trong mục {tab.label}.</p>}
      <ul data-testid="community-items" className="flex flex-col gap-2">
        {items.map((it) => (
          <li
            key={it.id}
            data-testid="community-item"
            className="flex flex-col gap-2 rounded-2xl bg-surface p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                {'title' in it && <p className="font-bold break-words text-ink">{it.title}</p>}
                <p className="text-sm text-muted">
                  <Link href={`/u/${it.author.id}`} className="font-medium text-brand underline">
                    {it.author.name}
                  </Link>
                  {' · '}
                  {formatRelative(it.createdAt)}
                  {'course' in it && it.course ? ` · ${it.course.code}` : ''}
                </p>
              </div>
              {!it.mine && (
                <SafetyMenu
                  className="-mt-2 -mr-2 shrink-0"
                  targetType={tab.type === 'study' ? 'STUDY_POST' : 'CLASSIFIED'}
                  targetId={it.id}
                  noun="bài đăng"
                  block={{ userId: it.author.id, name: it.author.name }}
                  onBlocked={() => void qc.invalidateQueries({ queryKey: ['community', tab.id] })}
                />
              )}
            </div>
            <p className="break-words whitespace-pre-wrap">{it.body}</p>
            <div className="flex justify-end">
              {it.mine ? (
                <button
                  type="button"
                  onClick={() => setConfirmId(it.id)}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 font-medium"
                >
                  <Trash2 size={20} aria-hidden className="text-brand" />
                  Xóa
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void contact(it.id)}
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent"
                >
                  <MessageCircle size={20} aria-hidden />
                  Liên hệ
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        danger
        open={!!confirmId}
        title="Xóa bài đăng này?"
        confirmLabel="Xóa"
        errorFallback="Không xóa được bài."
        onClose={() => setConfirmId(null)}
        onConfirm={remove}
      />
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <p className="text-center text-muted">Đang tải thêm...</p>}
    </>
  );
}
