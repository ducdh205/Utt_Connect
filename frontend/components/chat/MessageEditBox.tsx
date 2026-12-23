'use client';

import { type MessageDto } from '@utt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch, errorMessage } from '@/lib/api';
import { patchInThread } from '@/lib/chat';

/** Sửa tin ngay trong bong bóng: Enter để lưu (Shift+Enter xuống dòng), Escape để hủy. */
export function MessageEditBox({ message, onDone }: { message: MessageDto; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState(message.body);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if (text.trim() === message.body.trim()) return onDone();
    setBusy(true);
    setError(null);
    try {
      const m = await apiFetch<MessageDto>(`/messages/${message.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: text }),
      });
      patchInThread(qc, m.conversationId, m.id, { body: m.body, editedAt: m.editedAt });
      onDone();
    } catch (e) {
      setError(errorMessage(e, 'Không sửa được tin nhắn.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex min-w-56 flex-col gap-1">
      <textarea
        aria-label="Sửa tin nhắn"
        autoFocus
        value={text}
        rows={Math.min(6, Math.max(2, text.split('\n').length))}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onDone();
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void save();
          }
        }}
        className="w-full resize-none rounded-lg bg-surface px-2 py-1 text-base text-ink focus-visible:outline-accent"
      />
      {error && (
        <span role="alert" className="text-sm text-on-brand">
          {error}
        </span>
      )}
      <span className="flex justify-end gap-2 text-sm">
        <button type="button" onClick={onDone} className="min-h-9 rounded-lg px-3 font-semibold underline">
          Hủy
        </button>
        <button
          type="button"
          disabled={busy || (!text.trim() && message.attachments.length === 0)}
          onClick={() => void save()}
          className="min-h-9 rounded-lg bg-accent px-3 font-bold text-on-accent disabled:opacity-50"
        >
          Lưu
        </button>
      </span>
    </span>
  );
}
