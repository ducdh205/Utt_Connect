import { useEffect, useRef } from 'react';

/** Ô gõ chữ đầu tiên; không tính ô chọn tệp, ô đánh dấu. */
const FIRST_FIELD = 'textarea, input:not([type=file], [type=checkbox], [type=radio], [type=hidden])';

function showModal(d: HTMLDialogElement) {
  d.showModal();
  // Trình duyệt chọn phần tử bấm được đầu tiên, thường là nút Đóng: gõ chữ tới dấu cách là hộp đóng mất.
  d.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
}

/**
 * Gọi trong sự kiện `cancel` để hộp không đóng. Lần thứ hai liền nhau trình duyệt ép đóng (vd. nút Back của Android)
 * và không chặn được, nên đóng xong thì mở lại ngay.
 */
export function refuseClose(e: Event) {
  e.preventDefault();
  if (!e.cancelable) e.target?.addEventListener('close', reopen, { capture: true, once: true });
}

/** Hàm đứng riêng để gọi refuseClose hai lần cho một sự kiện vẫn chỉ mở lại một lần. */
function reopen(e: Event) {
  e.stopImmediatePropagation();
  showModal(e.target as HTMLDialogElement);
}

/**
 * Mở/đóng <dialog> gốc theo `open`, đặt con trỏ vào ô gõ chữ đầu tiên (không có thì trình duyệt tự chọn).
 * showModal() lo bẫy focus, Escape và trả focus về chỗ đã bấm.
 * `onOpen` chạy ngay trước khi mở (vd. xóa lỗi cũ).
 */
export function useModalDialog(open: boolean, onOpen?: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      onOpen?.();
      opener.current = document.activeElement;
      showModal(d);
    }
    if (!open && d.open) d.close();
    // Chỉ chạy khi `open` đổi; onOpen là hàm mới mỗi lần render nên không đưa vào deps.
  }, [open]);
  // Hộp bị gỡ khỏi trang lúc còn mở thì trình duyệt không trả tiêu điểm: tự trả.
  useEffect(() => () => {
    if (document.activeElement === document.body && opener.current instanceof HTMLElement) opener.current.focus();
  }, []);
  return ref;
}

/**
 * Quy tắc chung cho mọi <dialog>, gọi một lần ở khung trang:
 * - Có nút đang chạy (aria-busy) thì không đóng: người dùng sẽ tưởng đã hủy được, còn lỗi thì không ai báo.
 * - Đang chạy hiệu ứng đóng thì khóa lại ngay, để không bấm, không Tab vào và trình đọc không đọc nữa.
 */
export function useDialogRules() {
  useEffect(() => {
    // Trình duyệt chỉ cho chặn Esc ở lần đầu, nên tự hỏi hộp trước: hộp từ chối thì trình duyệt không nhận được phím nữa.
    const onKey = (e: KeyboardEvent) => {
      const d = document.querySelector('dialog[open]');
      if (e.key !== 'Escape' || e.isComposing || !d) return;
      if (!d.dispatchEvent(new Event('cancel', { cancelable: true }))) e.preventDefault();
    };
    const onCancel = (e: Event) => {
      if (e.target instanceof HTMLDialogElement && e.target.querySelector('button[aria-busy=true]')) refuseClose(e);
    };
    const onToggle = (e: Event) => {
      if (!(e.target instanceof HTMLDialogElement)) return;
      const closing = (e as ToggleEvent).newState === 'closed';
      e.target.inert = closing;
      e.target.ariaHidden = closing ? 'true' : null;
    };
    // Hai sự kiện của <dialog> không nổi bọt nên phải bắt ở pha capture.
    document.addEventListener('beforetoggle', onToggle, { capture: true });
    document.addEventListener('cancel', onCancel, { capture: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('beforetoggle', onToggle, { capture: true });
      document.removeEventListener('cancel', onCancel, { capture: true });
      document.removeEventListener('keydown', onKey);
    };
  }, []);
}
