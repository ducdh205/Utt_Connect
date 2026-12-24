'use client';

import { type ReportTargetType } from '@utt/shared';
import { Ban, Flag, MoreHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Popover } from '@/components/ui/Popover';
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
  placement?: 'bottom-end' | 'top-end';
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
  placement,
  className = '',
}: SafetyMenuProps) {
  const [reporting, setReporting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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

  const items = [...actions];
  if (report) items.push({ label: 'Báo cáo', icon: <Flag size={18} aria-hidden />, onSelect: () => setReporting(true) });
  if (remove) items.push({ label: 'Xóa', icon: <Trash2 size={18} aria-hidden />, onSelect: () => setRemoving(true) });
  if (block) items.push({ label: `Chặn ${block.name}`, icon: <Ban size={18} aria-hidden />, onSelect: () => void doBlock() });

  return (
    <div className={className}>
      <Popover
        role="menu"
        placement={placement}
        label={`Tùy chọn cho ${noun}`}
        button={<MoreHorizontal size={20} aria-hidden />}
        buttonClassName="flex size-[44px] items-center justify-center rounded-full text-muted hover:bg-hover"
        panelClassName="w-56 p-1"
      >
        {(close) =>
          items.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                a.onSelect();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left hover:bg-hover"
            >
              {a.icon} {a.label}
            </button>
          ))
        }
      </Popover>
      {report && (
        <ReportDialog
          open={reporting}
          targetType={targetType}
          targetId={targetId}
          noun={noun}
          onClose={() => setReporting(false)}
          onSent={() => setNotice('Đã gửi báo cáo. Cảm ơn bạn.')}
        />
      )}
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
