'use client';

import type { MessageDto } from '@utt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileDown, HelpCircle, MoreHorizontal, Pencil, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Popover } from '@/components/ui/Popover';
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
  const [recalling, setRecalling] = useState(false);
  const canRecall = Date.now() - new Date(message.createdAt).getTime() < RECALL_WINDOW_MS;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 8000);
    return () => clearTimeout(t);
  }, [notice]);

  async function saveQuestion() {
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
  const items = [
    { show: canEdit, label: 'Sửa', Icon: Pencil, onSelect: () => onEdit?.() },
    { show: canRecall, label: 'Thu hồi', Icon: Undo2, onSelect: () => setRecalling(true) },
    { show: canSaveQuestion, label: 'Lưu thành câu hỏi', Icon: HelpCircle, onSelect: () => void saveQuestion() },
    { show: canSaveFiles, label: 'Lưu tệp vào tài liệu', Icon: FileDown, onSelect: () => void saveFiles() },
  ].filter((i) => i.show);
  if (items.length === 0) return null;

  return (
    <>
      <Popover
        role="menu"
        placement="top-end"
        label="Tùy chọn cho tin nhắn của bạn"
        button={<MoreHorizontal size={20} aria-hidden />}
        buttonClassName="flex h-11 w-11 items-center justify-center text-muted"
        panelClassName="w-56 p-1"
      >
        {(close) =>
          items.map(({ label, Icon, onSelect }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onSelect();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left hover:bg-hover"
            >
              <Icon size={18} aria-hidden /> {label}
            </button>
          ))
        }
      </Popover>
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
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md flex-col gap-1 rounded-2xl bg-raised p-3 text-ink shadow-float"
        >
          <span>{notice.text}</span>
          {notice.href && (
            <Link href={notice.href} className="flex min-h-11 items-center font-semibold text-brand underline">
              {notice.linkLabel}
            </Link>
          )}
        </p>
      )}
    </>
  );
}
