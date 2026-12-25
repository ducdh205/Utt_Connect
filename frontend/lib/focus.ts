import { useEffect } from 'react';

const REGION = 'li, article, form, section, [role=tabpanel], dialog, main';

/** Kèm dòng kế bên của mỗi dòng: dòng mất thì tới dòng sau, rồi dòng trước, rồi mới tới vùng bao ngoài. */
const withNeighbours = (path: Element[]) =>
  path
    .flatMap((el) => (el.matches('li, article') ? [el, el.nextElementSibling, el.previousElementSibling] : [el]))
    .filter((el) => el !== null);

/** Đặt làm `ref` cho lời báo: vừa hiện ra thì cuộn vào tầm mắt. */
export const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * Phần tử đang giữ tiêu điểm biến mất (nút "Thử lại" nhường chỗ cho nội dung, nút đổi theo trạng thái, dòng bị xóa) thì
 * đưa tiêu điểm về dòng kế bên hoặc vùng gần nhất còn lại quanh nó, không để rơi về đầu trang. Gọi một lần ở khung trang.
 */
export function useKeepFocus() {
  useEffect(() => {
    /** Phần tử có tiêu điểm gần nhất và các phần tử bao ngoài; trong hộp thoại thì nối tiếp chỗ đã mở hộp. */
    let path: Element[] = [];
    let outside: Element[] = [];
    let timer = 0;
    const gone = (el: Element) => !el.isConnected || !!el.closest('dialog:not([open])') || !el.checkVisibility();

    const onFocus = (e: FocusEvent) => {
      path = withNeighbours(e.composedPath().filter((el) => el instanceof Element));
      const dialog = path.findIndex((el) => el instanceof HTMLDialogElement);
      if (dialog < 0) outside = path;
      else path = [...path.slice(0, dialog + 1), ...outside];
    };
    const check = () => {
      // Máy bận thì phần tử đã ẩn vẫn còn giữ tiêu điểm tới lần vẽ sau.
      const at = document.activeElement ?? document.body;
      if ((at !== document.body && !gone(at)) || !path.length || !gone(path[0])) return;
      const region = path.find((el) => el.matches(REGION) && !gone(el));
      if (!(region instanceof HTMLElement)) return;
      region.tabIndex = -1;
      region.focus({ preventScroll: true });
    };
    // Chờ một nhịp: nơi nào tự đặt tiêu điểm (ô nhập tin, hộp thoại) thì được làm trước.
    const later = () => {
      timer ||= window.setTimeout(() => {
        timer = 0;
        check();
      }, 100);
    };
    // Bấm ra chỗ trống là chủ động bỏ tiêu điểm: phần tử đó có biến mất sau này cũng thôi.
    const onBlur = () =>
      setTimeout(() => {
        if (document.activeElement === document.body && path.length && !gone(path[0])) path = [];
      });
    const mo = new MutationObserver(later);
    mo.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    // Sự kiện của <dialog> không nổi bọt nên phải bắt ở pha capture.
    document.addEventListener('close', later, { capture: true });
    return () => {
      clearTimeout(timer);
      mo.disconnect();
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('close', later, { capture: true });
    };
  }, []);
}
