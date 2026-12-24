'use client';

import type { MessageDto, ReadersDto } from '@utt/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Attachments } from '@/components/chat/Attachments';
import { PollCard } from '@/components/chat/PollCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { PostSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { addToThread, markReadOnServer, useConversation } from '@/lib/chat';
import { formatRelative } from '@/lib/time';
import { useQueryClient } from '@tanstack/react-query';

function Readers({ conversationId, messageId }: { conversationId: string; messageId: string }) {
  const [data, setData] = useState<ReadersDto | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setError(null);
    try {
      setData(await apiFetch<ReadersDto>(`/conversations/${conversationId}/messages/${messageId}/reads`));
    } catch (e) {
      setError(errorMessage(e, 'Không tải được danh sách đã đọc.'));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={open}
        className="min-h-11 self-start font-semibold text-brand underline"
      >
        {open ? 'Ẩn danh sách đã đọc' : 'Xem ai đã đọc'}
      </button>
      {error && <ErrorNote>{error}</ErrorNote>}
      {open && data && (
        <div data-testid="readers" className="flex flex-col gap-2 text-sm">
          <p className="font-semibold text-ink">
            Đã đọc {data.read.length} · Chưa đọc {data.unread.length}
          </p>
          {data.unread.length > 0 && (
            <p>
              <span className="font-semibold text-brand">Chưa đọc: </span>
              {data.unread.map((u) => u.name).join(', ')}
            </p>
          )}
          {data.read.length > 0 && (
            <p>
              <span className="font-semibold text-brand">Đã đọc: </span>
              {data.read.map((u) => u.name).join(', ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Kênh Thông báo của lớp: ai cũng đọc, giảng viên đăng (`canPost`) và xem đã đọc/chưa đọc theo từng tin. */
export function AnnouncementsTab({
  conversationId,
  isLecturer,
  canPost,
  meId,
}: {
  conversationId: string;
  isLecturer: boolean;
  canPost: boolean;
  meId: string | undefined;
}) {
  const qc = useQueryClient();
  const q = useConversation(conversationId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  /** Mã của bản đang gửi, chưa đăng được thì gửi lại bằng đúng mã này để máy chủ không tạo bản thứ hai. */
  const clientId = useRef('');
  const lastRead = useRef<string | null>(null);

  // Tin mới nhất ở trên cùng của danh sách hiển thị.
  const messages = [...(q.data?.messages ?? [])].reverse();
  const newestOther = messages.find((m) => m.sender.id !== meId);
  useEffect(() => {
    if (!newestOther || !meId || lastRead.current === newestOther.id || document.visibilityState !== 'visible') return;
    lastRead.current = newestOther.id;
    markReadOnServer(qc, conversationId, newestOther.id);
  }, [newestOther, meId, conversationId, qc]);

  function edit(value: string) {
    setText(value);
    clientId.current = '';
  }

  async function post(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setPostError(null);
    clientId.current ||= crypto.randomUUID();
    try {
      const m = await apiFetch<MessageDto>(`/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ clientId: clientId.current, body: text }),
      });
      addToThread(qc, m);
      edit('');
    } catch (err) {
      setPostError(errorMessage(err, 'Không đăng được thông báo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {canPost && (
        <form onSubmit={post} className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <label className="flex flex-col gap-1">
            <span>Đăng thông báo cho cả lớp</span>
            <textarea
              value={text}
              onChange={(e) => edit(e.target.value)}
              rows={3}
              maxLength={4000}
              className="min-h-11 w-full rounded-lg border border-field bg-surface px-3 py-2 text-base text-ink"
            />
          </label>
          {postError && <ErrorNote>{postError}</ErrorNote>}
          <Button type="submit" busy={busy} busyLabel="Đang đăng…" disabled={!text.trim()} className="lg:self-end">
            Đăng thông báo
          </Button>
        </form>
      )}
      <LoadState q={q} label="Đang tải thông báo…" message="Không tải được thông báo.">
        <PostSkeleton />
      </LoadState>
      {q.data && messages.length === 0 && (
        <EmptyState title="Chưa có thông báo nào." hint="Khi giảng viên đăng, cả lớp đều nhận được." />
      )}
      <ul className="flex flex-col gap-3">
        {messages.map((m) => (
          <Card as="li" key={m.id} data-testid="announcement" className="flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={m.sender.name} id={m.sender.id} src={m.sender.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words text-ink">{m.sender.name}</p>
                <p className="text-sm text-muted">{formatRelative(m.createdAt)}</p>
              </div>
            </div>
            {m.pollId ? (
              <PollCard pollId={m.pollId} />
            ) : (
              m.body && <p className="break-words whitespace-pre-wrap text-ink">{m.body}</p>
            )}
            <Attachments items={m.attachments} />
            {isLecturer && <Readers conversationId={conversationId} messageId={m.id} />}
          </Card>
        ))}
      </ul>
    </>
  );
}
