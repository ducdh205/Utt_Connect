'use client';

import type { MessageDto } from '@utt/shared';
import { FileDown, HelpCircle, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';

type Notice = { text: string; href?: string; linkLabel?: string };

/** Menu "⋯" trên tin của chính mình trong hội thoại lớp: lưu thành câu hỏi của môn, lưu tệp vào tài liệu. */
export function MessageMenu({ message }: { message: MessageDto }) {
  const [open, setOpen] = useState(false);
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
      const q = await apiFetch<{ id: string; courseId: string }>(`/messages/${message.id}/question`, { method: 'POST' });
      setNotice({ text: 'Đã lưu thành câu hỏi của môn.', href: `/courses/${q.courseId}?tab=qa&q=${q.id}`, linkLabel: 'Xem câu hỏi' });
    } catch (e) {
      setNotice({ text: e instanceof ApiError ? e.message : 'Không lưu được thành câu hỏi.' });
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
      setNotice({ text: 'Đã lưu tệp vào tài liệu của lớp.', href: `/courses/${courseId}?tab=documents`, linkLabel: 'Xem tài liệu' });
    } catch (e) {
      setNotice({ text: e instanceof ApiError ? e.message : 'Không lưu được tệp vào tài liệu.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="relative">
      <button type="button" aria-label="Tùy chọn cho tin nhắn của bạn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-11 w-11 items-center justify-center text-muted">
        <MoreHorizontal size={20} aria-hidden />
      </button>
      {open && (
        <ul role="menu" className="absolute right-0 bottom-full z-30 w-56 rounded-lg border border-line bg-surface py-1 shadow-lg">
          {message.body.trim() && (
            <li role="none">
              <button type="button" role="menuitem" onClick={() => void saveQuestion()} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink">
                <HelpCircle size={18} aria-hidden /> Lưu thành câu hỏi
              </button>
            </li>
          )}
          {message.attachments.length > 0 && (
            <li role="none">
              <button type="button" role="menuitem" onClick={() => void saveFiles()} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-ink">
                <FileDown size={18} aria-hidden /> Lưu tệp vào tài liệu
              </button>
            </li>
          )}
        </ul>
      )}
      {notice && (
        <p role="status" data-testid="message-menu-notice" className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3 text-ink shadow-lg">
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
