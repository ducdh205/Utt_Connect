'use client';

import { useQueryClient } from '@tanstack/react-query';
import { TOPIC_LABELS, type PostDto, type ReactionDto, type ReactionKind } from '@utt/shared';
import { Check, ChevronRight, MessageCircle, Pencil, Pin, PinOff, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ImageGrid } from '@/components/ui/ImageGrid';
import { apiFetch, errorMessage } from '@/lib/api';
import { refreshGroup } from '@/lib/groups';
import { patchPost, removePost } from '@/lib/post-cache';
import { formatDateTime, formatRelative } from '@/lib/time';
import { CommentSection } from './CommentSection';
import { PostEditDialog } from './PostEditDialog';
import { ReactionButton, ReactionSummary } from './ReactionButton';

const LONG_CHARS = 400;
const LONG_LINES = 6;

export function PostCard({
  post: initial,
  canDelete,
  viewerId,
  initialComments,
  inGroup,
  onDeleted,
  onError,
}: {
  /** Mở sẵn khung bình luận (bài mở từ thông báo). */
  initialComments?: boolean;
  /** Đang ở trang của nhóm: ẩn tên nhóm, hiện nhãn "Đã ghim". */
  inGroup?: boolean;
  post: PostDto;
  canDelete: boolean;
  viewerId?: string;
  /** Nơi gọi tự giữ danh sách riêng thì bỏ bài ở đây; bảng tin và trang cá nhân đã được cập nhật sẵn. */
  onDeleted?: (id: string) => void;
  onError: (message: string) => void;
}) {
  const qc = useQueryClient();
  const [post, setPost] = useState(initial);
  const [editing, setEditing] = useState(false);
  const likes = post.reactionCount;
  // Danh sách vừa có bản mới của bài này (tải lại, hoặc sửa ở nơi khác): hiện theo bản mới.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setPost(initial);
  }
  const [showComments, setShowComments] = useState(!!initialComments);
  const [focusComment, setFocusComment] = useState(false);
  const [busy, setBusy] = useState(false);
  const isLong = post.body.length > LONG_CHARS || post.body.split('\n').length > LONG_LINES;
  const [expanded, setExpanded] = useState(!isLong);
  const mine = viewerId === post.author.id;
  const big = post.images.length === 0 && post.body.length <= 85 && !post.body.includes('\n');

  /** Đổi bài đang hiện và ghi vào các danh sách đang nhớ. */
  function update(change: (p: PostDto) => PostDto) {
    setPost(change);
    patchPost(qc, post.id, change);
  }

  function drop() {
    onDeleted?.(post.id);
    removePost(qc, post.id);
    if (post.group) void refreshGroup(qc, post.group.id);
  }

  /** Việc của trưởng và phó nhóm: duyệt, từ chối, ghim, bỏ ghim. */
  async function moderate(action: 'approve' | 'reject' | 'pin', method: 'POST' | 'DELETE' = 'POST') {
    if (busy || !post.group) return;
    setBusy(true);
    try {
      await apiFetch(`/groups/${post.group.id}/posts/${post.id}/${action}`, { method });
      // Bài vừa duyệt phải hiện trên bảng tin của mình.
      if (action === 'approve') void qc.resetQueries({ queryKey: ['feed'] });
      await refreshGroup(qc, post.group.id);
    } catch (e) {
      onError(errorMessage(e, 'Không thực hiện được. Hãy thử lại.'));
    } finally {
      setBusy(false);
    }
  }

  /** kind = null: bỏ cảm xúc. */
  async function react(kind: ReactionKind | null) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await apiFetch<ReactionDto>(
        `/posts/${post.id}/react`,
        kind ? { method: 'POST', body: JSON.stringify({ kind }) } : { method: 'DELETE' },
      );
      update((p) => ({ ...p, ...r }));
    } catch (e) {
      onError(errorMessage(e, 'Không thả được cảm xúc.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    try {
      await apiFetch(`/posts/${post.id}`, { method: 'DELETE' });
      drop();
    } catch (e) {
      onError(errorMessage(e, 'Không xóa được bài viết.'));
    }
  }

  const authorHref = post.page ? `/pages/${post.page.id}` : `/u/${post.author.id}`;
  const authorName = post.page ? post.page.name : post.author.name;
  const pinAction = post.pinnedAt
    ? { label: 'Bỏ ghim', icon: <PinOff size={18} aria-hidden />, onSelect: () => void moderate('pin', 'DELETE') }
    : { label: 'Ghim bài', icon: <Pin size={18} aria-hidden />, onSelect: () => void moderate('pin') };
  const action = 'flex min-h-10 flex-1 items-center justify-center gap-2 rounded-md font-semibold hover:bg-hover';

  return (
    <Card as="article" data-testid="post" className="flex flex-col">
      <header className="flex items-start gap-2 px-4 pt-3">
        <Link href={authorHref} aria-label={authorName} className="shrink-0">
          <Avatar
            name={authorName}
            id={post.page?.id ?? post.author.id}
            src={post.page ? null : post.author.avatarUrl}
            size="md"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="leading-tight">
            <Link
              href={authorHref}
              data-testid={post.page ? 'post-page' : undefined}
              className="font-semibold text-ink hover:underline"
            >
              {authorName}
            </Link>
            {post.page && <span className="text-sm text-muted"> · đăng bởi {post.author.name}</span>}
            {post.group && !inGroup && (
              <>
                <ChevronRight size={16} aria-label="trong nhóm" className="mx-0.5 inline text-muted" />
                <Link href={`/groups/${post.group.id}`} className="font-semibold text-ink hover:underline">
                  {post.group.name}
                </Link>
              </>
            )}
          </p>
          <p className="flex flex-wrap items-center gap-x-1 text-sm text-muted">
            <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>
              {formatRelative(post.createdAt)}
            </time>
            <span aria-hidden>·</span>
            <span className="font-semibold text-info">{TOPIC_LABELS[post.topic]}</span>
            {post.editedAt && (
              <>
                <span aria-hidden>·</span>
                <span title={`Sửa lúc ${formatDateTime(post.editedAt)}`}>Đã chỉnh sửa</span>
              </>
            )}
            {post.pending && (
              <span className="rounded-full bg-brand-soft px-2 font-semibold text-brand">Đang chờ duyệt</span>
            )}
            {inGroup && post.pinnedAt && (
              <span className="flex items-center gap-1 rounded-full bg-brand-soft px-2 font-semibold text-brand">
                <Pin size={14} aria-hidden />
                Đã ghim
              </span>
            )}
          </p>
        </div>
        <SafetyMenu
          className="-mt-1 -mr-2 shrink-0"
          targetType="POST"
          targetId={post.id}
          noun="bài viết"
          actions={[
            ...(mine
              ? [{ label: 'Sửa bài viết', icon: <Pencil size={18} aria-hidden />, onSelect: () => setEditing(true) }]
              : []),
            ...(post.canModerate && !post.pending ? [pinAction] : []),
          ]}
          report={!mine}
          block={mine ? undefined : { userId: post.author.id, name: post.author.name }}
          onBlocked={drop}
          remove={
            canDelete || post.canModerate
              ? {
                  confirm: `Xóa bài viết này? Bài sẽ biến mất khỏi ${post.group ? 'nhóm' : 'bảng tin'}.`,
                  onConfirm: remove,
                }
              : undefined
          }
        />
      </header>
      <div className="px-4 pt-2 pb-3">
        <p
          className={`break-words whitespace-pre-wrap text-ink ${big ? 'text-2xl' : 'text-base'} ${expanded ? '' : 'line-clamp-5'}`}
        >
          {post.body}
        </p>
        {!expanded && (
          <button type="button" onClick={() => setExpanded(true)} className="font-semibold text-ink hover:underline">
            Xem thêm
          </button>
        )}
      </div>
      {post.images.length > 0 && <ImageGrid images={post.images} alt="Ảnh trong bài viết" />}
      {post.pending ? (
        post.canModerate && (
          <footer className="mx-4 flex gap-2 border-t border-line py-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void moderate('approve')}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-accent font-bold text-on-accent disabled:opacity-50"
            >
              <Check size={20} aria-hidden />
              Duyệt bài
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void moderate('reject')}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md bg-hover font-semibold text-ink disabled:opacity-50"
            >
              <X size={20} aria-hidden />
              Từ chối
            </button>
          </footer>
        )
      ) : (
        <>
          <div className="mx-4 flex items-center justify-between py-2 text-sm text-muted">
            <span className="flex items-center gap-1">
              {likes > 0 && <ReactionSummary top={post.topReactions} />}
              <span
                data-testid="like-count"
                aria-label={`${likes} lượt bày tỏ cảm xúc`}
                className={likes === 0 ? 'sr-only' : undefined}
              >
                {likes}
              </span>
            </span>
            <button type="button" onClick={() => setShowComments((v) => !v)} className="hover:underline">
              <span data-testid="comment-count">{post.commentCount}</span> bình luận
            </button>
          </div>
          {post.canInteract && (
            <footer className="mx-4 flex gap-1 border-t border-line py-1">
              <ReactionButton
                mine={post.myReaction}
                disabled={busy}
                className={action}
                onPick={(k) => void react(k)}
                onClear={() => void react(null)}
              />
              <button
                type="button"
                aria-label="Bình luận"
                aria-expanded={showComments}
                onClick={() => {
                  setShowComments(true);
                  setFocusComment(true);
                }}
                className={`${action} text-muted`}
              >
                <MessageCircle size={20} aria-hidden />
                <span aria-hidden>Bình luận</span>
              </button>
            </footer>
          )}
        </>
      )}
      {editing && (
        <PostEditDialog
          open
          post={post}
          onClose={() => setEditing(false)}
          onSaved={(p) => update((old) => ({ ...old, body: p.body, topic: p.topic, editedAt: p.editedAt }))}
        />
      )}
      {showComments && (
        <CommentSection
          postId={post.id}
          readOnly={!post.canInteract}
          autoFocus={focusComment}
          onCommented={() => update((p) => ({ ...p, commentCount: p.commentCount + 1 }))}
        />
      )}
    </Card>
  );
}
