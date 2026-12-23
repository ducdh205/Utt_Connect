import { useEffect, useRef } from 'react';

/** Ô gõ chữ đầu tiên; không tính ô chọn tệp, ô đánh dấu. */
const FIRST_FIELD = 'textarea, input:not([type=file], [type=checkbox], [type=radio], [type=hidden])';

/**
 * Mở/đóng <dialog> gốc theo `open`, đặt con trỏ vào ô gõ chữ đầu tiên (không có thì trình duyệt tự chọn).
 * showModal() lo bẫy focus, Escape và trả focus về chỗ đã bấm.
 * `onOpen` chạy ngay trước khi mở (vd. xóa lỗi cũ).
 */
export function useModalDialog(open: boolean, onOpen?: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      onOpen?.();
      d.showModal();
      // Trình duyệt chọn phần tử bấm được đầu tiên, thường là nút Đóng: gõ chữ tới dấu cách là hộp đóng mất.
      d.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
    }
    if (!open && d.open) d.close();
    // Chỉ chạy khi `open` đổi; onOpen là hàm mới mỗi lần render nên không đưa vào deps.
  }, [open]);
  return ref;
}

/**
 * Hộp thoại đang chạy hiệu ứng đóng vẫn còn trên màn hình: khóa lại ngay để không bấm, không Tab vào và trình đọc
 * không đọc nữa. Gọi một lần ở khung trang, dùng cho mọi <dialog>.
 */
export function useLockClosingDialogs() {
  useEffect(() => {
    const onToggle = (e: Event) => {
      if (!(e.target instanceof HTMLDialogElement)) return;
      const closing = (e as ToggleEvent).newState === 'closed';
      e.target.inert = closing;
      e.target.ariaHidden = closing ? 'true' : null;
    };
    // Sự kiện này không nổi bọt nên phải bắt ở pha capture.
    document.addEventListener('beforetoggle', onToggle, { capture: true });
    return () => document.removeEventListener('beforetoggle', onToggle, { capture: true });
  }, []);
}
