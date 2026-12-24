import { type RefObject, useEffect } from 'react';

/** Đóng menu đang mở khi bấm ra ngoài `root` hoặc nhấn Esc (Esc thì trả tiêu điểm về `button`). */
export function useDismiss(
  open: boolean,
  root: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
    // `close` là hàm mới mỗi lần render nhưng luôn làm cùng một việc.
  }, [open]);
}
