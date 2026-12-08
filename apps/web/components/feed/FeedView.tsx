'use client';

import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import type { Page, PostDto, Topic } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { CommentsSheet } from './CommentsSheet';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { TopicChips } from './TopicChips';

export function FeedView() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [composing, setComposing] = useState(false);
  const [commenting, setCommenting] = useState<PostDto | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const sentinel = useRef<HTMLDivElement>(null);

  const q = useInfiniteQuery({
    queryKey: ['feed', topic],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiFetch<Page<PostDto>>(`/feed?limit=20${topic ? `&topic=${topic}` : ''}${pageParam ? `&cursor=${pageParam}` : ''}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const posts = (q.data?.pages.flatMap((p) => p.items) ?? []).filter((p) => !removed.has(p.id));

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, posts.length]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Bảng tin</h1>
      <TopicChips value={topic} onChange={setTopic} />
      {note && <ErrorNote>{note}</ErrorNote>}
      {q.isPending && <p className="text-muted">Đang tải...</p>}
      {q.isError && <ErrorNote>Không tải được bảng tin. Hãy thử lại sau.</ErrorNote>}
      {q.isSuccess && posts.length === 0 && <p className="text-muted">Chưa có bài viết nào.</p>}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          viewerId={me?.id}
          canDelete={!!me && (me.id === p.author.id || me.role === 'MODERATOR' || me.role === 'ADMIN')}
          onComments={setCommenting}
          onDeleted={(id) => setRemoved((s) => new Set(s).add(id))}
          onError={setNote}
        />
      ))}
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <p className="text-center text-muted">Đang tải thêm...</p>}
      {q.isSuccess && !hasNextPage && posts.length > 0 && <p className="text-center text-muted">Bạn đã xem hết bài viết.</p>}

      <button
        type="button"
        aria-label="Đăng bài"
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-brand shadow-lg lg:bottom-8"
      >
        <Plus size={28} aria-hidden />
      </button>
      <PostComposer
        open={composing}
        onClose={() => setComposing(false)}
        onPosted={() => {
          setRemoved(new Set());
          void qc.resetQueries({ queryKey: ['feed'] });
        }}
      />
      <CommentsSheet
        post={commenting}
        onClose={() => setCommenting(null)}
        onCommented={(id) =>
          qc.setQueriesData<InfiniteData<Page<PostDto>>>({ queryKey: ['feed'] }, (d) =>
            d && { ...d, pages: d.pages.map((pg) => ({ ...pg, items: pg.items.map((x) => (x.id === id ? { ...x, commentCount: x.commentCount + 1 } : x)) })) },
          )
        }
      />
    </section>
  );
}
