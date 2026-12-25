'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isStaff, TOPIC_LABELS, type PostDto, type Topic } from '@utt/shared';
import { X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { reloadPosts } from '@/lib/post-cache';
import { ComposerBox } from './ComposerBox';
import { NearestDeadline } from './NearestDeadline';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { PostList } from './PostList';
import { TopicChips } from './TopicChips';
import { WelcomeCard } from './WelcomeCard';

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
          className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-hover"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <LoadState
        q={q}
        label="Đang mở bài viết…"
        message="Không mở được bài viết."
        back={
          <Button variant="outline" onClick={close}>
            Xem bảng tin
          </Button>
        }
      >
        <PostSkeleton />
      </LoadState>
      {gone && <Card className="p-4 text-muted">Bài viết đã được xóa.</Card>}
      {q.data && !gone && (
        <PostCard
          key={q.data.id}
          post={q.data}
          viewerId={me?.id}
          canDelete={!!me && (me.id === q.data.author.id || isStaff(me.role))}
          initialComments
          denied={isDenied(q.error)}
          onDeleted={() => setGone(true)}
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
  const filter = topic ? `?topic=${topic}` : '';

  return (
    <section className="flex flex-col gap-4">
      <h1 className="sr-only">Bảng tin</h1>
      <Suspense>
        <FocusedPost />
      </Suspense>
      <NearestDeadline />
      <WelcomeCard />
      <ComposerBox onOpen={(withImage) => setComposing(withImage ? 'image' : 'text')} />
      <TopicChips value={topic} onChange={setTopic} />
      <PostList
        key={topic ?? 'all'}
        queryKey={['feed', topic]}
        path={`/feed${filter}`}
        newCountPath={`/feed/new-count${filter}`}
        loadingLabel="Đang tải bảng tin…"
        emptyText={topic ? `Chưa có bài nào về ${TOPIC_LABELS[topic]}` : 'Chưa có bài viết nào'}
        emptyHint={topic ? 'Các chủ đề khác vẫn có thể có bài.' : 'Bài của bạn bè, lớp và câu lạc bộ sẽ hiện ở đây.'}
        emptyAction={
          topic && (
            <Button variant="outline" onClick={() => setTopic(null)}>
              Xem mọi chủ đề
            </Button>
          )
        }
      />
      <PostComposer
        open={composing !== false}
        pickOnOpen={composing === 'image'}
        defaultTopic={topic ?? undefined}
        onClose={() => setComposing(false)}
        onPosted={() => {
          void reloadPosts(qc, ['feed']);
          void qc.resetQueries({ queryKey: ['user-posts'] });
        }}
      />
    </section>
  );
}
