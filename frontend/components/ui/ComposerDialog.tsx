'use client';

import { X } from 'lucide-react';
import { refuseClose, useModalDialog } from '@/lib/dialog';

/**
 * Khung hộp thoại soạn nội dung kiểu mạng xã hội: tiêu đề giữa, nút đóng tròn, thân cuộn được.
 * Điện thoại: toàn màn hình; máy tính: giữa màn hình rộng 500px. Đóng khi đang có nội dung thì hỏi lại.
 */
export function ComposerDialog({
  open,
  title,
  onClose,
  dirty,
  busy,
  onDiscard,
  discardText = 'Bỏ bài viết này? Nội dung bạn đã nhập sẽ mất.',
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Có nội dung chưa đăng: hỏi trước khi đóng. */
  dirty?: boolean;
  busy?: boolean;
  /** Người dùng đồng ý bỏ nội dung chưa đăng: nơi gọi còn giữ nội dung đó thì xóa ở đây. */
  onDiscard?: () => void;
  /** Câu hỏi khi đóng lúc đang có nội dung chưa lưu. */
  discardText?: string;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const ref = useModalDialog(open);

  /** Trả về false nếu hộp phải ở lại: đang chạy, hoặc người dùng không muốn bỏ. */
  function requestClose() {
    if (busy || (dirty && !window.confirm(discardText))) return false;
    if (dirty) onDiscard?.();
    ref.current?.close();
    return true;
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onCancel={(e) => {
        // Ô chọn tệp bên trong cũng báo `cancel` khi người dùng không chọn gì.
        if (e.target !== e.currentTarget) return;
        if (requestClose()) e.preventDefault();
        else refuseClose(e.nativeEvent);
      }}
      className="modal modal-full p-0"
    >
      <form onSubmit={onSubmit} className="flex h-full max-h-[inherit] flex-col">
        <div className="relative flex min-h-[60px] shrink-0 items-center justify-center border-b border-line px-14">
          <p className="text-xl font-bold text-ink">{title}</p>
          <button
            type="button"
            aria-label="Đóng"
            onClick={requestClose}
            className="absolute right-2 flex size-[44px] items-center justify-center rounded-full bg-hover text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        {/* scroll-pt: nhảy tới một ô thì thấy cả nhãn ở trên ô đó. */}
        <div className="flex min-h-0 flex-1 scroll-pt-12 flex-col gap-3 overflow-y-auto p-4 *:shrink-0">{children}</div>
      </form>
    </dialog>
  );
}
