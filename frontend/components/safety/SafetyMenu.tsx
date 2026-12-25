'use client';

import { type ReportTargetType } from '@utt/shared';
import { Ban, Flag, MoreHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Popover } from '@/components/ui/Popover';
import { useIsBlocked, useSetBlocked } from '@/lib/blocks';
import { notifyDone } from '@/lib/notice';
import { ReportDialog } from './ReportDialog';
import { ConfirmRemoveDialog } from './ConfirmRemoveDialog';

interface SafetyMenuProps {
  targetType: ReportTargetType;
  targetId: string;
  /** Nhãn đọc cho trình đọc màn hình, ví dụ "bài viết", "tin nhắn". */
  noun: string;
  /** Có thì thêm mục "Chặn <tên>", trừ khi đã chặn rồi. `managed`: nội dung nằm trong nhóm người xem quản lý. */
  block?: { userId: string; name: string; managed?: boolean };
  /** Mọi chỗ đang mở đã tự làm mới; chỉ dùng khi trang cần làm thêm việc khác. */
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
  const [blocking, setBlocking] = useState(false);
  const setBlocked = useSetBlocked();
  const blocked = useIsBlocked(block?.userId);

  const items = [...actions];
  if (report) items.push({ label: 'Báo cáo', icon: <Flag size={18} aria-hidden />, onSelect: () => setReporting(true) });
  if (remove) items.push({ label: 'Xóa', icon: <Trash2 size={18} aria-hidden />, onSelect: () => setRemoving(true) });
  if (block && !blocked)
    items.push({ label: `Chặn ${block.name}`, icon: <Ban size={18} aria-hidden />, onSelect: () => setBlocking(true) });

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
      {block && (
        <ConfirmDialog
          open={blocking}
          title={`Chặn ${block.name}?`}
          confirmLabel="Chặn"
          errorFallback="Không chặn được người này."
          onClose={() => setBlocking(false)}
          onConfirm={async () => {
            await setBlocked(block.userId, true);
            notifyDone(`Đã chặn ${block.name}. Muốn bỏ chặn, vào Cài đặt, mục Người đã chặn.`);
            onBlocked?.();
          }}
        >
          <p>
            Hai bên sẽ không thấy bài, bình luận, hồ sơ của nhau và không nhắn riêng được. Trong lớp học thì vẫn thấy
            nhau.
          </p>
          {block.managed && <p>Bạn quản lý nhóm này nên vẫn thấy bài và bình luận của họ trong nhóm.</p>}
          <p>
            Nếu người này quản lý một nhóm bạn tham gia, họ vẫn thấy bài của bạn trong nhóm đó.
            {/* Người và tin nhắn thì chặn xong vẫn báo cáo được: ở mục Người đã chặn, ở đoạn chat cũ. */}
            {targetType !== 'USER' && targetType !== 'MESSAGE' && ` Muốn báo cáo ${noun} này thì hãy báo cáo trước khi chặn.`}
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
