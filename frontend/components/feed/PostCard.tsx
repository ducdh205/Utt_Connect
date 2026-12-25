'use client';

import { useQueryClient } from '@tanstack/react-query';
import { TOPIC_LABELS, type PostDto, type ReactionDto, type ReactionKind } from '@utt/shared';
import { Check, ChevronRight, MessageCircle, Pencil, Pin, PinOff, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ImageGrid } from '@/components/ui/ImageGrid';
import { ApiError, apiFetch, errorMessage } from '@/lib/api';
import { intoView } from '@/lib/focus';
import { refreshGroup, refreshGroupInfo, useGroup } from '@/lib/groups';
import { patchPost, removePost } from '@/lib/post-cache';
import { formatDateTime, formatRelative } from '@/lib/time';
import { CommentSection } from './CommentSection';
import { PostEditDialog } from './PostEditDialog';
import { PostTint } from './PostTint';
import { ReactionButton, ReactionSummary } from './ReactionButton';

const LONG_CHARS = 400;
const LONG_LINES = 6;

export function PostCard({
  post: initial,
  canDelete,
  viewerId,
  initialComments,
  inGroup,
  review,
  denied,
  onDeleted,
}: {
  /** Mở sẵn khung bình luận (bài mở từ thông báo). */
  initialComments?: boolean;
  /** Đang ở trang của nhóm: ẩn tên nhóm, hiện nhãn "Đã ghim" và mục ghim. */
  inGroup?: boolean;
  /** Thẻ trong danh sách để duyệt: có bản sửa đang chờ thì hiện bản sửa, bài đang đăng nằm trong mục bấm để xem. */
  review?: boolean;
  /** Không còn được xem: ẩn hết, chỉ giữ bình luận đang gõ dở (nơi gọi nói lý do). */
  denied?: boolean;
  post: PostDto;
  canDelete: boolean;
  viewerId?: string;
  /** Nơi gọi tự giữ danh sách riêng thì bỏ bài ở đây; bảng tin và trang cá nhân đã được cập nhật sẵn. */
  onDeleted?: (id: string) => void;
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
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  /** Bài không còn để xem (người khác vừa từ chối): lời báo đứng vào chỗ thẻ bài. */
  const [replacedBy, setReplacedBy] = useState<string | null>(null);
  /** Bản sửa đang được duyệt ở thẻ này. Không ghi vào bài: bài đang đăng ở nơi khác vẫn phải là bản cũ. */
  const edit = review ? post.pendingEdit : null;
  const waiting = post.pending || !!edit;
  const { topic, body } = edit ?? post;
  const isLong = body.length > LONG_CHARS || body.split('\n').length > LONG_LINES;
  const [opened, setOpened] = useState(false);
  const expanded = opened || !isLong;
  const mine = viewerId === post.author.id;
  // Đã rời hoặc bị cấm khỏi nhóm thì không sửa được nữa; bài đang chờ thì chỉ thành viên mới mở được.
  const canEdit = mine && (post.canInteract || post.pending);
  const big = post.images.length === 0 && body.length <= 85 && !body.includes('\n');
  const tinted = big && !post.page && post.author.role !== 'LECTURER';

  /** Đổi bài đang hiện và ghi vào các danh sách đang nhớ. */
  function update(change: (p: PostDto) => PostDto) {
    setPost(change);
    patchPost(qc, post.id, change);
  }

  /**
   * Câu báo lỗi. Bài trong nhóm mà bị từ chối hoặc không tìm thấy thì xem lại bài trước: có thể vừa rời hoặc bị cấm
   * khỏi nhóm. Bài không còn xem được thì lời báo thay chỗ thẻ; không tải lại danh sách bài, vì lời báo sẽ mất theo.
   */
  async function explain(e: unknown, fallback: string): Promise<string> {
    if (!post.group || !(e instanceof ApiError) || (e.status !== 403 && e.status !== 404)) return errorMessage(e, fallback);
    let now: PostDto;
    try {
      now = await apiFetch<PostDto>(`/posts/${post.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setReplacedBy('Bài này không còn xem được: đã bị xóa, hoặc bạn không còn ở trong nhóm.');
        void refreshGroupInfo(qc, post.group.id);
      }
      return e.message;
    }
    void refreshGroup(qc, post.group.id);
    update(() => now);
    return now.canInteract ? e.message : 'Bạn không còn ở trong nhóm này nên không bình luận hay bày tỏ cảm xúc được.';
  }

  /** Làm một việc với bài; lỗi hiện ngay tại thẻ và mất đi khi thao tác lại. Việc có hộp hỏi lại thì hộp tự báo lỗi. */
  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(await explain(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  /** Việc của trưởng và phó nhóm: duyệt, từ chối, ghim, bỏ ghim. */
  async function moderate(action: 'approve' | 'reject' | 'pin', method: 'POST' | 'DELETE' = 'POST') {
    if (!post.group) return;
    try {
      // Gửi kèm bản đang nhìn: bài vừa đổi thì máy chủ không duyệt nhầm bản chưa ai xem.
      const seen = action === 'pin' ? undefined : JSON.stringify({ topic, body });
      await apiFetch(`/groups/${post.group.id}/posts/${post.id}/${action}`, { method, body: seen });
    } catch (e) {
      if (action === 'pin' || !(e instanceof ApiError) || e.status !== 409) throw e;
      return showOutcome(post.group.id, e.message);
    }
    // Bài vừa duyệt phải hiện trên bảng tin của mình.
    if (action === 'approve') void qc.resetQueries({ queryKey: ['feed'] });
    await refreshGroup(qc, post.group.id);
  }
  const runModerate = (...args: Parameters<typeof moderate>) =>
    void run(() => moderate(...args), 'Không thực hiện được. Hãy thử lại.');

  /**
   * Bài vừa được sửa, hoặc người khác vừa duyệt, từ chối, xóa: tải lại riêng bài để thẻ hiện đúng và nói chuyện gì đã xảy ra.
   * Không tải lại cả danh sách bài chờ, vì thẻ sẽ biến mất cùng lời báo.
   */
  async function showOutcome(groupId: string, message: string) {
    try {
      const now = await apiFetch<PostDto>(`/posts/${post.id}`);
      update(() => now);
      if (now.pending || now.pendingEdit) setError(message);
      else if (!edit) setError('Người khác vừa duyệt bài này, bài đã lên nhóm.');
      else if (now.body === body && now.topic === topic) setError('Người khác vừa duyệt bản sửa này.');
      else setError('Bản sửa này không còn chờ duyệt, bài đang đăng giữ nguyên.');
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      setReplacedBy(`Bài của ${authorName} không còn chờ duyệt: đã bị từ chối hoặc bị xóa.`);
    }
    await refreshGroupInfo(qc, groupId);
  }

  /** kind = null: bỏ cảm xúc. */
  async function react(kind: ReactionKind | null) {
    if (busy) return;
    await run(async () => {
      const r = await apiFetch<ReactionDto>(
        `/posts/${post.id}/react`,
        kind ? { method: 'POST', body: JSON.stringify({ kind }) } : { method: 'DELETE' },
      );
      update((p) => ({ ...p, ...r }));
    }, 'Không thả được cảm xúc.');
  }

  async function remove() {
    await apiFetch(`/posts/${post.id}`, { method: 'DELETE' });
    onDeleted?.(post.id);
    removePost(qc, post.id);
    if (post.group) void refreshGroup(qc, post.group.id);
  }

  const authorHref = post.page ? `/pages/${post.page.id}` : `/u/${post.author.id}`;
  const authorName = post.page ? post.page.name : post.author.name;
  const pinAction = post.pinnedAt
    ? { label: 'Bỏ ghim', icon: <PinOff size={18} aria-hidden />, onSelect: () => runModerate('pin', 'DELETE') }
    : { label: 'Ghim bài', icon: <Pin size={18} aria-hidden />, onSelect: () => runModerate('pin') };
  const action = 'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg font-semibold transition-transform duration-(--t-press) hover:bg-hover active:scale-[0.96]';

  const gone = denied || !!replacedBy;
  // Có `key` để khi bài bị ẩn vẫn là khung này, chữ đang gõ không mất.
  const comments = showComments && !waiting && (
    <CommentSection
      key="comments"
      postId={post.id}
      draftOnly={gone}
      readOnly={!post.canInteract}
      managed={post.canModerate}
      autoFocus={focusComment}
      onCommented={() => update((p) => ({ ...p, commentCount: p.commentCount + 1 }))}
      onError={explain}
    />
  );

  if (gone)
    return (
      <Card as="article" className="break-words text-ink empty:hidden">
        {replacedBy && (
          <p role="status" className="p-4">
            {replacedBy}
          </p>
        )}
        {comments}
      </Card>
    );

  return (
    <Card as="article" data-testid="post" className="fade-in flex flex-col">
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
          <p className="leading-tight break-words">
            <Link
              href={authorHref}
              data-testid={post.page ? 'post-page' : undefined}
              className="font-semibold text-ink hover:underline"
            >
              {authorName}
            </Link>
            {post.page && !post.authorHidden && (
              <span className="text-sm text-muted"> · đăng bởi {post.author.name}</span>
            )}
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
            <span className="font-semibold text-info">{TOPIC_LABELS[topic]}</span>
            {post.editedAt && (
              <>
                <span aria-hidden>·</span>
                <span title={`Sửa lúc ${formatDateTime(post.editedAt)}`}>Đã chỉnh sửa</span>
              </>
            )}
            {(waiting || (mine && post.pendingEdit)) && (
              <span className="rounded-full bg-brand-soft px-2 font-semibold text-brand">
                {edit ? 'Bản sửa' : post.pending ? 'Đang chờ duyệt' : 'Bản sửa đang chờ duyệt'}
              </span>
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
            ...(canEdit
              ? [{ label: 'Sửa bài viết', icon: <Pencil size={18} aria-hidden />, onSelect: () => setEditing(true) }]
              : []),
            ...(inGroup && post.canModerate && !waiting ? [pinAction] : []),
          ]}
          report={!mine}
          block={
            mine || post.authorHidden
              ? undefined
              : { userId: post.author.id, name: post.author.name, managed: post.canModerate }
          }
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
        {tinted ? (
          <PostTint topic={topic}>{body}</PostTint>
        ) : (
          <p
            className={`break-words whitespace-pre-wrap text-ink ${big ? 'text-2xl' : 'text-base'} ${expanded ? '' : 'line-clamp-5'}`}
          >
            {body}
          </p>
        )}
        {!expanded && (
          <button type="button" onClick={() => setOpened(true)} className="min-h-11 font-semibold text-ink hover:underline">
            Xem thêm
          </button>
        )}
      </div>
      {post.images.length > 0 && <ImageGrid images={post.images} alt="Ảnh trong bài viết" />}
      {edit && (
        <details className="mx-4 mb-2 rounded-lg border border-line px-3">
          <summary className="cursor-pointer py-2.5 font-semibold text-ink">Xem bản đang đăng</summary>
          <p className="text-sm font-semibold text-info">{TOPIC_LABELS[post.topic]}</p>
          <p className="pb-3 break-words whitespace-pre-wrap text-ink">{post.body}</p>
        </details>
      )}
      {error && (
        <div ref={intoView} className="px-4 py-2">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {waiting ? (
        post.canModerate && (
          <footer className="mx-4 flex gap-2 border-t border-line py-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => runModerate('approve')}
              className="flex min-h-11 flex-auto items-center justify-center gap-2 rounded-lg bg-accent font-bold text-on-accent disabled:opacity-50"
            >
              <Check size={20} aria-hidden />
              {edit ? 'Duyệt bản sửa' : 'Duyệt bài'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setError(null);
                setRejecting(true);
              }}
              className="flex min-h-11 flex-auto items-center justify-center gap-2 rounded-lg bg-hover font-semibold text-ink disabled:opacity-50"
            >
              <X size={20} aria-hidden />
              Từ chối
            </button>
            <ConfirmDialog
              open={rejecting}
              title={edit ? 'Từ chối bản sửa này?' : 'Từ chối bài này?'}
              confirmLabel={edit ? 'Từ chối bản sửa' : 'Từ chối bài'}
              errorFallback="Không từ chối được bài."
              onClose={() => setRejecting(false)}
              onConfirm={() => moderate('reject')}
            >
              <p>
                {edit
                  ? 'Bài đang đăng và bình luận vẫn giữ nguyên, chỉ bản sửa bị bỏ.'
                  : 'Bài sẽ bị xóa và người viết được báo là bài bị từ chối.'}
              </p>
            </ConfirmDialog>
          </footer>
        )
      ) : (
        <>
          <div className="mx-4 flex items-center justify-between text-sm text-muted">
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
            <button type="button" onClick={() => setShowComments((v) => !v)} className="min-h-11 hover:underline">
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
          onSaved={({ body, topic, editedAt, pendingEdit, editNeedsApproval }) =>
            update((old) => ({ ...old, body, topic, editedAt, pendingEdit, editNeedsApproval }))
          }
        />
      )}
      {comments}
      {showComments && !waiting && !post.canInteract && post.group && <JoinToComment groupId={post.group.id} />}
    </Card>
  );
}

/** Người bị cấm thì không mời: bài mở từ tìm kiếm không cho biết điều đó nên phải hỏi nhóm. */
function JoinToComment({ groupId }: { groupId: string }) {
  const { data: group } = useGroup(groupId);
  if (!group || group.myStatus === 'BANNED') return null;
  return <p className="px-4 pb-3 text-sm text-muted">Vào nhóm để bình luận.</p>;
}
