'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { isStaff, type Page, type PostDto, type Topic } from '@utt/shared';
import { X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { ComposerBox } from './ComposerBox';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { TopicChips } from './TopicChips';
import { WelcomeCard } from './WelcomeCard';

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
    queryFn: ({ pageParam }) =>
      apiFetch<Page<PostDto>>(`${path}${sep}limit=20${pageParam ? `&cursor=${pageParam}` : ''}`),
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
          canDelete={!!me && (me.id === p.author.id || isStaff(me.role))}
          onDeleted={(id) => setRemoved((s) => new Set(s).add(id))}
          onError={setNote}
        />
      ))}
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <PostSkeleton />}
      {q.isSuccess && !hasNextPage && posts.length > 0 && (
        <p className="py-2 text-center text-muted">Bạn đã xem hết bài viết.</p>
      )}
    </>
  );
}

/** Bài được mở từ thông báo (/?post=ID): hiện ở đầu bảng tin, mở sẵn bình luận. */
function FocusedPost() {
  const router = useRouter();
  const id = useSearchParams().get('post');
  const { data: me } = useMe();
  const [gone, setGone] = useState(false);
  const q = useQuery({
    queryKey: ['post', id],
    queryFn: () => apiFetch<PostDto>(`/posts/${id}`),
    enabled: !!id,
    retry: false,
  });
  if (!id) return null;
  const close = () => router.replace('/', { scroll: false });
  return (
    <div data-testid="focused-post" className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <p className="font-semibold text-muted">Bài viết từ thông báo</p>
        <button
          type="button"
          onClick={close}
          aria-label="Đóng bài viết này"
          className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-hover"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      {q.isPending && <PostSkeleton />}
      {q.isError && <ErrorNote>{errorMessage(q.error, 'Không mở được bài viết.')}</ErrorNote>}
      {gone && <Card className="p-4 text-muted">Bài viết đã được xóa.</Card>}
      {q.data && !gone && (
        <PostCard
          key={q.data.id}
          post={q.data}
          viewerId={me?.id}
          canDelete={!!me && (me.id === q.data.author.id || isStaff(me.role))}
          initialComments
          onDeleted={() => setGone(true)}
          onError={() => undefined}
        />
      )}
      <hr className="border-line" />
    </div>
  );
}

export function FeedView() {
  const qc = useQueryClient();
  const [topic, setTopic] = useState<Topic | null>(null);
  const [composing, setComposing] = useState<false | 'text' | 'image'>(false);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Bảng tin</h1>
      <Suspense>
        <FocusedPost />
      </Suspense>
      <WelcomeCard />
      <ComposerBox onOpen={(withImage) => setComposing(withImage ? 'image' : 'text')} />
      <TopicChips value={topic} onChange={setTopic} />
      <PostList
        key={topic ?? 'all'}
        queryKey={['feed', topic]}
        path={`/feed${topic ? `?topic=${topic}` : ''}`}
        emptyText="Chưa có bài viết nào."
      />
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
