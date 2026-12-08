'use client';

import { TOPIC_LABELS, type PostDto, type ReactionDto } from '@utt/shared';
import { Heart, MessageCircle, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ApiError, apiFetch } from '@/lib/api';
import { formatRelative } from '@/lib/time';

export function PostCard({
  post,
  canDelete,
  viewerId,
  onComments,
  onDeleted,
  onError,
}: {
  post: PostDto;
  canDelete: boolean;
  viewerId?: string;
  onComments: (p: PostDto) => void;
  onDeleted: (id: string) => void;
  onError: (message: string) => void;
}) {
  const [liked, setLiked] = useState(post.reactedByMe);
  const [likes, setLikes] = useState(post.reactionCount);
  const [busy, setBusy] = useState(false);

  async function toggleLike() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await apiFetch<ReactionDto>(`/posts/${post.id}/react`, { method: liked ? 'DELETE' : 'POST' });
      setLiked(r.reactedByMe);
      setLikes(r.reactionCount);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Không thả được cảm xúc.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm('Xóa bài viết này?')) return;
    try {
      await apiFetch(`/posts/${post.id}`, { method: 'DELETE' });
      onDeleted(post.id);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Không xóa được bài viết.');
    }
  }

  return (
    <article data-testid="post" className="rounded-lg border border-line bg-surface p-4">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {post.page ? (
              <Link href={`/pages/${post.page.id}`} data-testid="post-page" className="font-bold text-brand underline">
                {post.page.name}
              </Link>
            ) : (
              <span className="font-bold text-ink">{post.author.name}</span>
            )}
            <span className="rounded-full border border-info px-2 text-sm text-ink">{TOPIC_LABELS[post.topic]}</span>
          </p>
          <p className="text-sm text-muted">{formatRelative(post.createdAt)}</p>
        </div>
        <div className="-mt-2 -mr-2 flex shrink-0">
          {viewerId && viewerId !== post.author.id && (
            <SafetyMenu targetType="POST" targetId={post.id} noun="bài viết" block={{ userId: post.author.id, name: post.author.name }} onBlocked={() => onDeleted(post.id)} />
          )}
          {canDelete && (
          <button type="button" aria-label="Xóa bài viết" onClick={() => void remove()} className="flex h-11 w-11 shrink-0 items-center justify-center text-ink">
            <Trash2 size={20} aria-hidden />
          </button>
          )}
        </div>
      </header>
      <p className="mt-2 text-base break-words whitespace-pre-wrap text-ink">{post.body}</p>
      {post.images.length > 0 && (
        <div className={`mt-3 grid gap-1 overflow-hidden rounded-lg ${post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {post.images.map((img) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={img.id} src={img.url} alt="Ảnh trong bài viết" loading="lazy" className={`w-full bg-canvas object-cover ${post.images.length === 1 ? 'max-h-96' : 'aspect-square'}`} />
          ))}
        </div>
      )}
      <footer className="mt-2 flex items-center gap-2">
        <button
          type="button"
          aria-pressed={liked}
          aria-label={liked ? 'Bỏ thích' : 'Thích'}
          onClick={() => void toggleLike()}
          className="flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-ink"
        >
          <Heart size={22} aria-hidden className={liked ? 'fill-accent text-brand' : 'text-brand'} />
          <span data-testid="like-count">{likes}</span>
        </button>
        <button type="button" aria-label="Bình luận" onClick={() => onComments(post)} className="flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-2 text-ink">
          <MessageCircle size={22} aria-hidden className="text-brand" />
          <span data-testid="comment-count">{post.commentCount}</span>
        </button>
      </footer>
    </article>
  );
}
