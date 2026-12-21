'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { Page, PostDto, Topic } from '@utt/shared';
import { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { ComposerBox } from './ComposerBox';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { TopicChips } from './TopicChips';

/** Danh sách bài có cuộn vô hạn; dùng cho bảng tin (/feed) và trang cá nhân (/users/:id/posts). */
export function PostList({ queryKey, path, emptyText }: { queryKey: unknown[]; path: string; emptyText: string }) {
  const { data: me } = useMe();
  const [note, setNote] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const sentinel = useRef<HTMLDivElement>(null);
  const sep = path.includes('?') ? '&' : '?';

  const q = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => apiFetch<Page<PostDto>>(`${path}${sep}limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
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
    <>
      {note && <ErrorNote>{note}</ErrorNote>}
      {q.isPending && (
        <>
          <PostSkeleton />
          <PostSkeleton />
        </>
      )}
      {q.isError && <ErrorNote>Không tải được bài viết. Hãy thử lại sau.</ErrorNote>}
      {q.isSuccess && posts.length === 0 && (
        <Card className="p-6 text-center text-muted">
          <p>{emptyText}</p>
        </Card>
      )}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          viewerId={me?.id}
          canDelete={!!me && (me.id === p.author.id || me.role === 'MODERATOR' || me.role === 'ADMIN')}
          onDeleted={(id) => setRemoved((s) => new Set(s).add(id))}
          onError={setNote}
        />
      ))}
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <PostSkeleton />}
      {q.isSuccess && !hasNextPage && posts.length > 0 && <p className="py-2 text-center text-muted">Bạn đã xem hết bài viết.</p>}
    </>
  );
}

export function FeedView() {
  const qc = useQueryClient();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [composing, setComposing] = useState<false | 'text' | 'image'>(false);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Bảng tin</h1>
      <ComposerBox onOpen={(withImage) => setComposing(withImage ? 'image' : 'text')} />
      <TopicChips value={topic} onChange={setTopic} />
      <PostList key={topic ?? 'all'} queryKey={['feed', topic]} path={`/feed${topic ? `?topic=${topic}` : ''}`} emptyText="Chưa có bài viết nào." />
      <PostComposer
        open={composing !== false}
        pickOnOpen={composing === 'image'}
        onClose={() => setComposing(false)}
        onPosted={() => {
          void qc.resetQueries({ queryKey: ['feed'] });
          void qc.resetQueries({ queryKey: ['user-posts'] });
        }}
      />
    </section>
  );
}
