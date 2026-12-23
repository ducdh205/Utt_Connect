'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDismiss } from '@/lib/dismiss';

/** Khoảng cách tới nút và tới mép màn hình. */
const GAP = 8;

const ORIGIN = {
  'bottom-end': 'origin-top-right',
  right: 'origin-top-left',
  'top-start': 'origin-bottom-left',
  'top-end': 'origin-bottom-right',
};

/**
 * Nút + bảng thả xuống: đóng khi bấm ra ngoài, nhấn Esc (trả tiêu điểm về nút), khi trang cuộn hoặc khi gọi close().
 * Bảng dùng position: fixed, đặt theo khung nút và kẹp trong màn hình, nên không bị vùng cuộn chứa nút cắt mất.
 */
export function Popover({
  label,
  button,
  buttonClassName = '',
  panelClassName = '',
  placement = 'bottom-end',
  children,
  testId,
}: {
  label: string;
  button: React.ReactNode;
  buttonClassName?: string;
  panelClassName?: string;
  placement?: keyof typeof ORIGIN;
  children: (close: () => void) => React.ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, root, btn, close);

  useEffect(() => {
    if (!open) return;
    // Chỉ tính vùng cuộn đang chứa nút; cuộn trong bảng hay trong khung chat bên cạnh thì không.
    const onScroll = (e: Event) => {
      if ((e.target as Node).contains(btn.current)) setOpen(false);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [open]);

  useLayoutEffect(() => {
    const p = panel.current;
    const b = btn.current;
    if (!open || !p || !b) return;
    const place = () => {
      const at = b.getBoundingClientRect();
      // offsetWidth/Height không bị hiệu ứng scale lúc mở làm sai.
      const [w, h] = [p.offsetWidth, p.offsetHeight];
      const x = placement === 'right' ? at.right + GAP : placement === 'top-start' ? at.left : at.right - w;
      const y = placement === 'right' ? at.top : placement === 'bottom-end' ? at.bottom + GAP : at.top - h - GAP;
      const clamp = (v: number, size: number, max: number) => Math.max(GAP, Math.min(v, max - size - GAP));
      p.style.left = `${clamp(x, w, document.documentElement.clientWidth)}px`;
      p.style.top = `${clamp(y, h, window.innerHeight)}px`;
    };
    place();
    // Nội dung tải xong làm bảng cao lên, hoặc cửa sổ đổi cỡ.
    const ro = new ResizeObserver(place);
    ro.observe(p);
    window.addEventListener('resize', place);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [open, placement]);

  return (
    <div ref={root} className="relative">
      <button
        ref={btn}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="true"
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
        className={buttonClassName}
      >
        {button}
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          className={`menu-pop fixed z-40 max-h-[calc(100dvh-5rem)] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl bg-raised text-ink shadow-float ${ORIGIN[placement]} ${panelClassName}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
