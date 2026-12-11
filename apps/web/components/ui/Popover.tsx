'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Nút + bảng thả xuống: đóng khi bấm ra ngoài, nhấn Esc (trả focus về nút) hoặc khi gọi close().
 * Bảng được neo phải dưới nút.
 */
export function Popover({
  label,
  button,
  buttonClassName = '',
  panelClassName = '',
  children,
  testId,
}: {
  label: string;
  button: React.ReactNode;
  buttonClassName?: string;
  panelClassName?: string;
  children: (close: () => void) => React.ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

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
          role="dialog"
          aria-label={label}
          className={`absolute top-full right-0 z-40 mt-2 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-lg bg-surface text-ink shadow-[0_4px_16px_rgb(0_0_0/0.2)] ${panelClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
