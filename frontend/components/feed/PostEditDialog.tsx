'use client';

import { POST_BODY_MAX, TOPICS, TOPIC_LABELS, type PostDto, type Topic } from '@utt/shared';
import { useState } from 'react';
import { ComposerDialog } from '@/components/ui/ComposerDialog';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

/** "Sửa bài viết": đổi nội dung và chủ đề của bài mình đã đăng (ảnh giữ nguyên). Chỉ gắn vào trang khi đang mở. */
export function PostEditDialog({
  open,
  post,
  onClose,
  onSaved,
}: {
  open: boolean;
  post: PostDto;
  onClose: () => void;
  onSaved: (p: PostDto) => void;
}) {
  // Có bản sửa đang chờ thì sửa tiếp bản đó. Giữ nguyên lúc mở, để danh sách tải lại không xóa chữ đang gõ.
  const [initial] = useState(post.pendingEdit ?? post);
  const [topic, setTopic] = useState<Topic>(initial.topic);
  const [body, setBody] = useState(initial.body);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const changed = body.trim() !== initial.body.trim() || topic !== initial.topic;
  // Còn bản sửa đang chờ mà nay không phải duyệt nữa: bấm Lưu là đăng luôn bản đó, dù không gõ thêm gì.
  const nothingToSend = !changed && (!post.pendingEdit || post.editNeedsApproval);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !body.trim()) return;
    if (nothingToSend) return onClose();
    setBusy(true);
    setError(null);
    try {
      onSaved(
        await apiFetch<PostDto>(`/posts/${post.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body, topic }),
        }),
      );
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Không lưu được bài viết.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ComposerDialog
      open={open}
      title="Sửa bài viết"
      onClose={onClose}
      dirty={changed}
      busy={busy}
      onSubmit={(e) => void submit(e)}
    >
      <label className="flex w-fit items-center gap-2 text-sm font-semibold text-ink">
        Chủ đề
        <select
          value={topic}
          onChange={(e) => setTopic(e.target.value as Topic)}
          className="min-h-9 rounded-lg bg-hover px-2 text-sm font-semibold text-ink"
        >
          {TOPICS.map((t) => (
            <option key={t} value={t}>
              {TOPIC_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <textarea
        aria-label="Nội dung"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={POST_BODY_MAX}
        rows={6}
        autoFocus
        className="w-full resize-y rounded-lg border border-field bg-surface p-3 text-base text-ink focus:outline-none"
      />
      {post.editNeedsApproval && (
        <p className="text-sm text-muted">
          Bản sửa sẽ chờ trưởng hoặc phó nhóm duyệt. Trong lúc chờ, mọi người vẫn thấy bài cũ.
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      <button
        type="submit"
        disabled={busy || !body.trim()}
        className="min-h-10 w-full rounded-lg bg-accent font-bold text-on-accent disabled:bg-hover disabled:text-muted"
      >
        {post.editNeedsApproval ? (busy ? 'Đang gửi…' : 'Gửi duyệt') : busy ? 'Đang lưu…' : 'Lưu'}
      </button>
    </ComposerDialog>
  );
}
