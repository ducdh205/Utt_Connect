'use client';

import { type ReportTargetType } from '@utt/shared';
import { Ban, Flag, MoreHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, errorMessage } from '@/lib/api';
import { ReportDialog } from './ReportDialog';
import { ConfirmRemoveDialog } from './ConfirmRemoveDialog';

interface SafetyMenuProps {
  targetType: ReportTargetType;
  targetId: string;
  /** Nhãn đọc cho trình đọc màn hình, ví dụ "bài viết", "tin nhắn". */
  noun: string;
  /** Có thì thêm mục "Chặn <tên>". */
  block?: { userId: string; name: string };
  onBlocked?: () => void;
  /** Hiện mục "Báo cáo" (mặc định có). Nội dung của chính mình thì tắt. */
  report?: boolean;
  /** Có thì thêm mục "Xóa" (tác giả hoặc người kiểm duyệt), hỏi lại bằng hộp thoại trước khi gọi `onConfirm`. */
  remove?: { confirm: string; onConfirm: () => Promise<void> };
  /** Mục thêm đặt trên cùng, ví dụ "Sửa bài viết", "Thu hồi". */
  actions?: { label: string; icon: React.ReactNode; onSelect: () => void }[];
  className?: string;
}

/** Menu "⋯" nhỏ: Báo cáo, Chặn và (khi được phép) Xóa. Dùng cho bài, bình luận, tin nhắn, hồ sơ, hỏi đáp, kinh nghiệm môn. */
export function SafetyMenu({
  targetType,
  targetId,
  noun,
  block,
  onBlocked,
  report = true,
  remove,
  actions = [],
  className = '',
}: SafetyMenuProps) {
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  async function doBlock() {
    setOpen(false);
    if (!block || !window.confirm(`Chặn ${block.name}? Hai bên sẽ không nhắn riêng hay xem hồ sơ của nhau.`)) return;
    try {
      await apiFetch('/blocks', { method: 'POST', body: JSON.stringify({ userId: block.userId }) });
      setNotice(`Đã chặn ${block.name}. Bỏ chặn tại mục Cài đặt.`);
      onBlocked?.();
    } catch (e) {
      setNotice(errorMessage(e, 'Không chặn được người này.'));
    }
  }

  return (
    <div ref={root} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={`Tùy chọn cho ${noun}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-hover"
      >
        <MoreHorizontal size={20} aria-hidden />
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute top-full right-0 z-30 w-56 rounded-lg bg-surface p-1 shadow-[0_4px_16px_rgb(0_0_0/0.2)]"
        >
          {actions.map((a) => (
            <li role="none" key={a.label}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  a.onSelect();
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-ink hover:bg-hover"
              >
                {a.icon} {a.label}
              </button>
            </li>
          ))}
          {report && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setReporting(true);
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-ink hover:bg-hover"
              >
                <Flag size={18} aria-hidden /> Báo cáo
              </button>
            </li>
          )}
          {remove && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setRemoving(true);
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-ink hover:bg-hover"
              >
                <Trash2 size={18} aria-hidden /> Xóa
              </button>
            </li>
          )}
          {block && (
            <li role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => void doBlock()}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-ink hover:bg-hover"
              >
                <Ban size={18} aria-hidden /> Chặn {block.name}
              </button>
            </li>
          )}
        </ul>
      )}
      <ReportDialog
        open={reporting}
        targetType={targetType}
        targetId={targetId}
        noun={noun}
        onClose={() => setReporting(false)}
        onSent={() => setNotice('Đã gửi báo cáo. Cảm ơn bạn.')}
      />
      {remove && (
        <ConfirmRemoveDialog
          open={removing}
          noun={noun}
          confirm={remove.confirm}
          onClose={() => setRemoving(false)}
          onConfirm={remove.onConfirm}
        />
      )}
      {notice && (
        <p
          role="status"
          data-testid="safety-notice"
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3 text-ink shadow-lg"
        >
          {notice}
        </p>
      )}
    </div>
  );
}
