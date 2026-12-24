import { type RefObject, useLayoutEffect, useRef } from 'react';

const TIMING = { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

/**
 * Tin mới ở cuối khi đang bám đáy: cả danh sách đẩy lên thay vì nhảy, tin của mình bay từ ô nhập, tin người khác mờ vào.
 * Mở hội thoại, tải tin cũ hay đang đọc phía trên thì không chạy. `keys` là clientId theo thứ tự đang hiện (chưa có
 * dữ liệu thì bỏ trống), khớp với các con cuối cùng của `list`; tin của mình có data-mine.
 */
export function useMessageMotion({
  scroller,
  list,
  composer,
  keys,
  stick,
}: {
  scroller: RefObject<HTMLElement | null>;
  list: RefObject<HTMLElement | null>;
  composer: RefObject<HTMLElement | null>;
  keys: string[] | undefined;
  stick: RefObject<boolean>;
}) {
  const shown = useRef<Set<string>>(undefined);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = keys && new Set(keys);
    const box = list.current;
    if (!keys || !before || !box || !scroller.current || !stick.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const last = keys.findLastIndex((k) => before.has(k));
    const added = keys.length - 1 - last;
    // Khung đang dời bằng transform thì kéo theo cả menu (position: fixed) đang mở bên trong.
    if (!added || (before.size > 0 && last < 0) || box.querySelector('[aria-expanded=true]')) return;

    const rows = [...box.children].slice(-added);
    const moving = new DOMMatrix(getComputedStyle(box).transform).m42;
    const height = box.getBoundingClientRect().bottom - rows[0].getBoundingClientRect().top;
    const rise = Math.min(height + moving, scroller.current.clientHeight);
    const from = composer.current?.getBoundingClientRect();
    const starts = rows.map((row): Keyframe => {
      if (!from || !row.hasAttribute('data-mine')) return { opacity: 0 };
      const at = (row.querySelector('[data-bubble]') ?? row).getBoundingClientRect();
      const y = from.top - (at.top - moving) - rise;
      return { opacity: 0, transform: `translate(${from.left - at.left}px, ${y}px) scale(0.96)` };
    });
    box.getAnimations().forEach((a) => a.cancel());
    box.animate([{ transform: `translateY(${rise}px)` }, { transform: 'none' }], TIMING);
    rows.forEach((row, i) => row.animate([starts[i], { opacity: 1, transform: 'none' }], TIMING));
  }, [keys, scroller, list, composer, stick]);
}
