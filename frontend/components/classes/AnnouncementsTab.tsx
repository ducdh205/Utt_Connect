'use client';

import type { MessageDto, ReadersDto } from '@utt/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { addToThread, markReadOnServer, useConversation } from '@/lib/chat';
import { formatShort } from '@/lib/time';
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

/** Kênh Thông báo của lớp: ai cũng đọc, giảng viên đăng (ẩn khi lớp ARCHIVED) và xem đã đọc/chưa đọc theo từng tin. */
export function AnnouncementsTab({
  conversationId,
  isLecturer,
  archived,
  meId,
}: {
  conversationId: string;
  isLecturer: boolean;
  archived: boolean;
  meId: string | undefined;
}) {
  const qc = useQueryClient();
  const { data, error, isLoading } = useConversation(conversationId);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const lastRead = useRef<string | null>(null);

  // Tin mới nhất ở trên cùng của danh sách hiển thị.
  const messages = [...(data?.messages ?? [])].reverse();
  const newestOther = messages.find((m) => m.sender.id !== meId);
  useEffect(() => {
    if (!newestOther || !meId || lastRead.current === newestOther.id || document.visibilityState !== 'visible') return;
    lastRead.current = newestOther.id;
    markReadOnServer(conversationId, newestOther.id);
  }, [newestOther, meId, conversationId]);

  async function post(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setPostError(null);
    try {
      const m = await apiFetch<MessageDto>(`/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ clientId: crypto.randomUUID(), body: text }),
      });
      addToThread(qc, m);
      setText('');
    } catch (err) {
      setPostError(errorMessage(err, 'Không đăng được thông báo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Thông báo của lớp</h2>
      {isLecturer && !archived && (
        <form
          onSubmit={post}
          className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
        >
          <label className="flex flex-col gap-1">
            <span>Đăng thông báo cho cả lớp</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              maxLength={4000}
              className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink"
            />
          </label>
          {postError && <ErrorNote>{postError}</ErrorNote>}
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
          >
            Đăng thông báo
          </button>
        </form>
      )}
      {isLoading && <p className="text-muted">Đang tải...</p>}
      {error && <ErrorNote>{errorMessage(error, 'Không tải được thông báo.')}</ErrorNote>}
      {data && messages.length === 0 && <p className="text-muted">Chưa có thông báo nào.</p>}
      <ul className="flex flex-col gap-3">
        {messages.map((m) => (
          <li
            key={m.id}
            data-testid="announcement"
            className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
          >
            <p className="text-sm text-muted">
              {m.sender.name} · {formatShort(m.createdAt)}
            </p>
            <p className="break-words whitespace-pre-wrap text-ink">{m.body}</p>
            {isLecturer && <Readers conversationId={conversationId} messageId={m.id} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
