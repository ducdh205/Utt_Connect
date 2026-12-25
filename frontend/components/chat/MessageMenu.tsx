'use client';

import type { MessageDto } from '@utt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileDown, Forward, HelpCircle, Pencil, Pin, PinOff, Reply, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiFetch, errorMessage } from '@/lib/api';
import { removeFromThread } from '@/lib/chat';
import { ForwardDialog } from './ForwardDialog';

/** Thu hồi được trong 24 giờ sau khi gửi (khớp với máy chủ). */
const RECALL_WINDOW_MS = 24 * 3_600_000;

type Notice = { text: string; href?: string; linkLabel?: string };

/**
 * Menu "⋯" của một tin: trả lời, chuyển tiếp, ghim. Tin của mình thêm sửa, thu hồi (trong 24 giờ) và, trong hội thoại
 * lớp, lưu thành câu hỏi hoặc lưu tệp vào tài liệu; tin người khác thêm báo cáo, chặn. Bình chọn chỉ ghim được.
 */
export function MessageMenu({
  message,
  mine,
  inClass,
  onReply,
  onEdit,
  onTogglePin,
  onRecall,
}: {
  message: MessageDto;
  mine: boolean;
  inClass?: boolean;
  /** Bỏ trống: kênh chỉ đọc. */
  onReply?: () => void;
  /** Bỏ trống: không sửa được. */
  onEdit?: () => void;
  /** Bỏ trống: không có quyền ghim. */
  onTogglePin?: () => void;
  /** Sắp thu hồi, tin sẽ biến mất. */
  onRecall: () => void;
}) {
  const qc = useQueryClient();
  const [forwarding, setForwarding] = useState(false);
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
    onRecall();
    await apiFetch(`/messages/${message.id}`, { method: 'DELETE' });
    removeFromThread(qc, message.conversationId, message.id);
  }

  const isPoll = !!message.pollId;
  const own = mine && !isPoll;
  const actions = [
    !!onReply && !isPoll && { label: 'Trả lời', icon: <Reply size={18} aria-hidden />, onSelect: onReply },
    !isPoll && {
      label: 'Chuyển tiếp',
      icon: <Forward size={18} aria-hidden />,
      onSelect: () => setForwarding(true),
    },
    !!onTogglePin &&
      (message.pinnedAt
        ? { label: 'Bỏ ghim', icon: <PinOff size={18} aria-hidden />, onSelect: onTogglePin }
        : { label: 'Ghim', icon: <Pin size={18} aria-hidden />, onSelect: onTogglePin }),
    // Sửa cùng hạn với thu hồi; tin chỉ có tệp vẫn thêm được chữ.
    own && canRecall && !!onEdit && { label: 'Sửa', icon: <Pencil size={18} aria-hidden />, onSelect: onEdit },
    own &&
      canRecall && { label: 'Thu hồi', icon: <Undo2 size={18} aria-hidden />, onSelect: () => setRecalling(true) },
    own &&
      inClass &&
      !!message.body.trim() && {
        label: 'Lưu thành câu hỏi',
        icon: <HelpCircle size={18} aria-hidden />,
        onSelect: () => void saveQuestion(),
      },
    own &&
      inClass &&
      message.attachments.length > 0 && {
        label: 'Lưu tệp vào tài liệu',
        icon: <FileDown size={18} aria-hidden />,
        onSelect: () => void saveFiles(),
      },
  ].filter((a) => !!a);
  if (actions.length === 0) return null;
  const safety = !mine && !isPoll;

  return (
    <>
      <SafetyMenu
        targetType="MESSAGE"
        targetId={message.id}
        noun={mine ? 'tin nhắn của bạn' : 'tin nhắn'}
        placement="top-end"
        actions={actions}
        report={safety}
        block={safety ? { userId: message.sender.id, name: message.sender.name } : undefined}
      />
      {forwarding && <ForwardDialog message={message} onClose={() => setForwarding(false)} />}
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
