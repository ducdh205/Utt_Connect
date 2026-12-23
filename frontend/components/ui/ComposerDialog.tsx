'use client';

import { X } from 'lucide-react';
import { useModalDialog } from '@/lib/dialog';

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
  /** Câu hỏi khi đóng lúc đang có nội dung chưa lưu. */
  discardText?: string;
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
}) {
  const ref = useModalDialog(open);

  function requestClose() {
    if (busy) return;
    if (dirty && !window.confirm(discardText)) return;
    ref.current?.close();
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      className="m-0 w-full max-w-none bg-surface p-0 text-ink backdrop:bg-surface/70 max-lg:h-dvh max-lg:max-h-none lg:m-auto lg:max-h-[90dvh] lg:max-w-[500px] lg:rounded-lg lg:shadow-[0_12px_28px_rgb(0_0_0/0.2)]"
    >
      <form onSubmit={onSubmit} className="flex h-full max-h-[inherit] flex-col">
        <div className="relative flex min-h-[60px] shrink-0 items-center justify-center border-b border-line px-14">
          <p className="text-xl font-bold text-ink">{title}</p>
          <button
            type="button"
            aria-label="Đóng"
            onClick={requestClose}
            className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-hover text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">{children}</div>
      </form>
    </dialog>
  );
}
