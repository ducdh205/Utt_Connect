import { useEffect, useRef } from 'react';

/**
 * Mở/đóng <dialog> gốc theo `open`. showModal() lo focus ban đầu, bẫy focus, Escape và trả focus về chỗ đã bấm.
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
    }
    if (!open && d.open) d.close();
    // Chỉ chạy khi `open` đổi; onOpen là hàm mới mỗi lần render nên không đưa vào deps.
  }, [open]);
  return ref;
}
