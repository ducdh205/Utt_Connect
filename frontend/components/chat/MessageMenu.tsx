'use client';

import type { MessageDto } from '@utt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileDown, HelpCircle, MoreHorizontal, Pencil, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiFetch, errorMessage } from '@/lib/api';
import { removeFromThread } from '@/lib/chat';

/** Thu hồi được trong 24 giờ sau khi gửi (khớp với máy chủ). */
const RECALL_WINDOW_MS = 24 * 3_600_000;

type Notice = { text: string; href?: string; linkLabel?: string };

/** Menu "⋯" trên tin của chính mình: thu hồi (trong 24 giờ); trong hội thoại lớp còn lưu thành câu hỏi của môn, lưu tệp vào tài liệu. */
export function MessageMenu({
  message,
  inClass,
  onEdit,
}: {
  message: MessageDto;
  inClass?: boolean;
  onEdit?: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [recalling, setRecalling] = useState(false);
  const canRecall = Date.now() - new Date(message.createdAt).getTime() < RECALL_WINDOW_MS;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  async function saveQuestion() {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    try {
      const q = await apiFetch<{ id: string; courseId: string }>(`/messages/${message.id}/question`, {
        method: 'POST',
      });
      setNotice({
        text: 'Đã lưu thành câu hỏi của môn.',
        href: `/courses/${q.courseId}?tab=qa&q=${q.id}`,
        linkLabel: 'Xem câu hỏi',
      });
    } catch (e) {
      setNotice({ text: errorMessage(e, 'Không lưu được thành câu hỏi.') });
    } finally {
      setBusy(false);
    }
  }

  async function saveFiles() {
    setOpen(false);
    if (busy) return;
    setBusy(true);
    try {
      let courseId = '';
      for (const a of message.attachments) {
        const d = await apiFetch<{ courseId: string }>(`/attachments/${a.id}/document`, { method: 'POST' });
        courseId = d.courseId;
      }
      setNotice({
        text: 'Đã lưu tệp vào tài liệu của lớp.',
        href: `/courses/${courseId}?tab=documents`,
        linkLabel: 'Xem tài liệu',
      });
    } catch (e) {
      setNotice({ text: errorMessage(e, 'Không lưu được tệp vào tài liệu.') });
    } finally {
      setBusy(false);
    }
  }

  async function recall() {
    await apiFetch(`/messages/${message.id}`, { method: 'DELETE' });
    removeFromThread(qc, message.conversationId, message.id);
  }

  const canSaveQuestion = inClass && !!message.body.trim();
  const canSaveFiles = inClass && message.attachments.length > 0;
  // Sửa cùng hạn với thu hồi; tin chỉ có tệp vẫn thêm được chữ.
  const canEdit = canRecall && !!onEdit;
  if (!canRecall && !canSaveQuestion && !canSaveFiles) return null;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label="Tùy chọn cho tin nhắn của bạn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center text-muted"
      >
        <MoreHorizontal size={20} aria-hidden />
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 bottom-full z-30 w-56 rounded-lg border border-line bg-surface py-1 shadow-lg"
        >
          {canEdit && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onEdit?.();
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink"
              >
                <Pencil size={18} aria-hidden /> Sửa
              </button>
            </li>
          )}
          {canRecall && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setRecalling(true);
                }}
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink"
              >
                <Undo2 size={18} aria-hidden /> Thu hồi
              </button>
            </li>
          )}
          {canSaveQuestion && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => void saveQuestion()}
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink"
              >
                <HelpCircle size={18} aria-hidden /> Lưu thành câu hỏi
              </button>
            </li>
          )}
          {canSaveFiles && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => void saveFiles()}
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink"
              >
                <FileDown size={18} aria-hidden /> Lưu tệp vào tài liệu
              </button>
            </li>
          )}
        </ul>
      )}
      <ConfirmDialog
        open={recalling}
        title="Thu hồi tin nhắn?"
        confirmLabel="Thu hồi"
        errorFallback="Không thu hồi được tin nhắn."
        onClose={() => setRecalling(false)}
        onConfirm={recall}
      >
        <p>Tin nhắn sẽ biến mất với mọi người trong cuộc trò chuyện.</p>
      </ConfirmDialog>
      {notice && (
        <p
          role="status"
          data-testid="message-menu-notice"
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3 text-ink shadow-lg"
        >
          <span>{notice.text}</span>
          {notice.href && (
            <Link href={notice.href} className="flex min-h-11 items-center font-semibold text-brand underline">
              {notice.linkLabel}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
