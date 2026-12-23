'use client';

import { useQueryClient } from '@tanstack/react-query';
import { FORWARD_TARGETS_MAX, toSearch, type MessageDto, type Page } from '@utt/shared';
import { Forward, Search } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { addToThread, conversationsKey, useConversations } from '@/lib/chat';
import { useModalDialog } from '@/lib/dialog';

/** Nút "Chuyển tiếp" cạnh tin nhắn, mở hộp chọn hội thoại. */
export function ForwardButton({ message }: { message: MessageDto }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Chuyển tiếp tin nhắn"
        onClick={() => setOpen(true)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover"
      >
        <Forward size={18} aria-hidden />
      </button>
      {open && <ForwardDialog message={message} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Chọn tối đa FORWARD_TARGETS_MAX hội thoại gửi được (bỏ hội thoại đang mở) rồi chuyển tiếp. */
function ForwardDialog({ message, onClose }: { message: MessageDto; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: conversations = [] } = useConversations();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useModalDialog(true);

  const needle = toSearch(q);
  const options = conversations.filter(
    (c) => c.id !== message.conversationId && !c.readOnly && (!needle || toSearch(c.title).includes(needle)),
  );
  const full = picked.length >= FORWARD_TARGETS_MAX;

  async function send() {
    if (busy || picked.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<Page<MessageDto>>(`/messages/${message.id}/forward`, {
        method: 'POST',
        body: JSON.stringify({ conversationIds: picked }),
      });
      r.items.forEach((m) => addToThread(qc, m));
      void qc.invalidateQueries({ queryKey: conversationsKey });
      ref.current?.close();
    } catch (e) {
      setError(errorMessage(e, 'Không chuyển tiếp được tin nhắn.'));
    } finally {
      setBusy(false);
    }
  }

  const preview =
    message.body || (message.attachments.length ? `[${message.attachments.map((a) => a.name).join(', ')}]` : '');

  return (
    <dialog ref={ref} aria-label="Chuyển tiếp tin nhắn" onClose={onClose} className="modal">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Chuyển tiếp tin nhắn</h2>
        <p className="line-clamp-3 rounded-lg bg-hover px-3 py-2 text-sm text-muted">{preview}</p>
        <label className="flex items-center gap-2 rounded-full bg-hover px-3 focus-within:ring-2 focus-within:ring-info">
          <Search size={18} aria-hidden className="text-muted" />
          <input
            type="search"
            aria-label="Tìm hội thoại"
            placeholder="Tìm hội thoại"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-10 flex-1 bg-transparent focus:outline-none"
          />
        </label>
        <ul className="flex max-h-72 flex-col overflow-y-auto">
          {options.length === 0 && <li className="px-2 py-4 text-muted">Không có hội thoại phù hợp.</li>}
          {options.map((c) => {
            const on = picked.includes(c.id);
            return (
              <li key={c.id}>
                <label
                  className={`flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-hover ${!on && full ? 'opacity-50' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => setPicked((l) => (on ? l.filter((x) => x !== c.id) : [...l, c.id]))}
                    className="h-5 w-5 accent-[var(--brand)]"
                  />
                  <Avatar name={c.title} id={c.peer?.id ?? c.id} src={c.peer?.avatarUrl ?? null} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{c.title}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {full && <p className="text-sm text-muted">Mỗi lần chuyển tiếp tối đa {FORWARD_TARGETS_MAX} hội thoại.</p>}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => ref.current?.close()} className="flex-1">
            Hủy
          </Button>
          <Button
            busy={busy}
            busyLabel="Đang gửi…"
            disabled={picked.length === 0}
            onClick={() => void send()}
            className="flex-1"
          >
            {picked.length ? `Gửi (${picked.length})` : 'Gửi'}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
