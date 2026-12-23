'use client';

import { type ReportTargetType } from '@utt/shared';
import { Ban, Flag, MoreHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiFetch, errorMessage } from '@/lib/api';
import { useDismiss } from '@/lib/dismiss';
import { ReportDialog } from './ReportDialog';
import { ConfirmRemoveDialog } from './ConfirmRemoveDialog';

/** Chừa chỗ cho thanh dưới của điện thoại. */
const BOTTOM_NAV = 80;
const item = 'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-ink hover:bg-hover';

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
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);

  useDismiss(open, root, button, () => setOpen(false));

  // Nút nằm sát đáy (sau thanh dưới của điện thoại) thì mở ngược lên.
  useLayoutEffect(() => {
    const m = menu.current;
    // offsetHeight không bị hiệu ứng scale lúc mở làm sai.
    setUp(!!m && m.getBoundingClientRect().top + m.offsetHeight > window.innerHeight - BOTTOM_NAV);
  }, [open]);

  /** Trả tiêu điểm về nút trước khi mở hộp thoại, để lúc hộp đóng thì tiêu điểm quay lại đúng đây. */
  function pick(action: () => void) {
    button.current?.focus();
    setOpen(false);
    action();
  }

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  async function doBlock() {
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
        ref={button}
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
          ref={menu}
          role="menu"
          className={`menu-pop absolute right-0 z-30 w-56 rounded-2xl bg-raised p-1 shadow-float ${up ? 'bottom-full origin-bottom-right' : 'top-full origin-top-right'}`}
        >
          {actions.map((a) => (
            <li role="none" key={a.label}>
              <button
                type="button"
                role="menuitem"
                onClick={() => pick(a.onSelect)}
                className={item}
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
                onClick={() => pick(() => setReporting(true))}
                className={item}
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
                onClick={() => pick(() => setRemoving(true))}
                className={item}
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
                onClick={() => pick(() => void doBlock())}
                className={item}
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
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-2xl bg-raised p-3 text-ink shadow-float"
        >
          {notice}
        </p>
      )}
    </div>
  );
}
