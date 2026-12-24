'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useDismiss } from '@/lib/dismiss';

/** Khoảng cách tới nút và tới mép màn hình. */
const GAP = 8;
/** Bảng mở xuống thì chừa chỗ cho thanh dưới của điện thoại. */
const BOTTOM_NAV = 80;

/**
 * Nút + bảng thả xuống: đóng khi bấm ra ngoài, khi trang cuộn, khi nút bị cuộn khuất, nhấn Esc hoặc gọi close() (hai
 * cách sau trả tiêu điểm về nút). Bảng dùng position: fixed, đặt theo khung nút và kẹp trong màn hình, nên không bị vùng cuộn chứa nút cắt mất.
 */
export function Popover({
  label,
  button,
  buttonClassName = '',
  panelClassName = '',
  placement = 'bottom-end',
  current,
  role = 'dialog',
  children,
  testId,
}: {
  label: string;
  button: React.ReactNode;
  buttonClassName?: string;
  panelClassName?: string;
  /** Thiếu chỗ ở phía đã chọn thì bảng lật sang phía kia của nút. */
  placement?: 'bottom-end' | 'right' | 'top-start' | 'top-end';
  /** Nút là mục đang mở trên menu điều hướng. */
  current?: boolean;
  /** `menu`: con là các nút role="menuitem". */
  role?: 'dialog' | 'menu';
  children: (close: () => void) => React.ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDismiss(open, root, btn, () => setOpen(false));
  // Trả tiêu điểm trước, để hộp thoại mở từ bảng này đóng lại thì tiêu điểm quay về đúng nút.
  const close = () => {
    btn.current?.focus();
    setOpen(false);
  };

  useLayoutEffect(() => {
    const p = panel.current;
    const b = btn.current;
    if (!open || !p || !b) return;
    // Khung chat đang đẩy lên theo tin mới thì cho tới chỗ ngay: bảng nằm trong khung đang dời sẽ lệch theo.
    for (const a of document.getAnimations()) {
      const e = a.effect;
      // Hiệu ứng lặp mãi không có điểm cuối, finish() sẽ ném lỗi.
      if (e instanceof KeyframeEffect && e.target?.contains(b) && e.getTiming().iterations !== Infinity) a.finish();
    }
    const opened = window.scrollY;
    const place = () => {
      const at = b.getBoundingClientRect();
      // offsetWidth/Height không bị hiệu ứng scale lúc mở làm sai.
      const [w, h] = [p.offsetWidth, p.offsetHeight];
      const x = placement === 'right' ? at.right + GAP : placement === 'top-start' ? at.left : at.right - w;
      const above = at.top - h - GAP;
      const below = at.bottom + GAP;
      const down = above < GAP || (placement === 'bottom-end' && below + h <= window.innerHeight - BOTTOM_NAV);
      const y = placement === 'right' ? at.top : down ? below : above;
      const clamp = (v: number, size: number, max: number) => Math.max(GAP, Math.min(v, max - size - GAP));
      const left = clamp(x, w, document.documentElement.clientWidth);
      const top = clamp(y, h, window.innerHeight);
      p.style.left = `${left}px`;
      p.style.top = `${top}px`;
      // Nở ra từ phía nút.
      p.style.transformOrigin = `${at.left + at.width / 2 - left}px ${at.top + at.height / 2 - top}px`;
    };
    place();
    // Nội dung tải xong làm bảng cao lên, hoặc cửa sổ đổi cỡ.
    const ro = new ResizeObserver(place);
    ro.observe(p);
    window.addEventListener('resize', place);
    const onScroll = (e: Event) => {
      const box = e.target as Node;
      // Cuộn trong bảng hay trong khung chat bên cạnh thì không tính.
      if (!box.contains(b)) return;
      // Khung chat tự cuộn mỗi khi có tin mới, nên bảng đi theo nút tới khi nút khuất.
      if (box instanceof Element) {
        const [view, at] = [box.getBoundingClientRect(), b.getBoundingClientRect()];
        if (at.bottom > view.top && at.top < view.bottom) return place();
      } else if (window.scrollY === opened) return; // Cuộn xong mới bấm mở, sự kiện cuộn tới trễ một nhịp.
      setOpen(false);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    // Bảng dài thì overscroll-contain giữ trang đứng yên; bảng ngắn không cuộn được nên phải tự chặn. Ctrl + lăn là thu phóng.
    const holdPage = (e: WheelEvent | TouchEvent) => {
      if (p.scrollHeight <= p.clientHeight && !e.ctrlKey) e.preventDefault();
    };
    p.addEventListener('wheel', holdPage, { passive: false });
    p.addEventListener('touchmove', holdPage, { passive: false });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [open, placement]);

  /** Menu: mũi tên, Home, End đi giữa các mục, kể cả khi tiêu điểm còn ở nút. */
  function onKeyDown(e: React.KeyboardEvent) {
    if (!open || role !== 'menu' || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const items = [...panel.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: at < 1 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
    items.at(to!)?.focus();
  }

  return (
    <div ref={root} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup={role}
        aria-current={current ? 'page' : undefined}
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
        className={buttonClassName}
      >
        {button}
      </button>
      {open && (
        <div
          ref={panel}
          role={role}
          aria-label={label}
          className={`menu-pop fixed z-40 max-h-[calc(100dvh-5rem)] max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-2xl bg-raised text-ink shadow-float ${panelClassName}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
