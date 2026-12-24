'use client';

import { REACTION_EMOJI, REACTION_KINDS, REACTION_LABELS, type ReactionKind } from '@utt/shared';
import { ThumbsUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const HOVER_OPEN_MS = 450;
const HOVER_CLOSE_MS = 300;
const LONG_PRESS_MS = 450;

/**
 * Nút "Thích" kiểu Facebook: bấm là Thích/Bỏ; rê chuột hoặc nhấn giữ (điện thoại) để chọn cảm xúc khác.
 * Bàn phím: mũi tên lên mở thanh chọn, Escape đóng.
 */
export function ReactionButton({
  mine,
  disabled,
  className,
  onPick,
  onClear,
}: {
  mine: ReactionKind | null;
  disabled?: boolean;
  className: string;
  onPick: (k: ReactionKind) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  /** Vừa chọn ở đây thì biểu tượng nảy; cảm xúc có từ trước thì đứng yên. */
  const [picked, setPicked] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLButtonElement>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const later = (fn: () => void, ms: number) => {
    clear();
    timer.current = setTimeout(fn, ms);
  };
  useEffect(() => clear, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.target instanceof Node && root.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  function pick(k: ReactionKind) {
    if (disabled) return;
    // Thanh cảm xúc sắp đóng, tiêu điểm về nút chính.
    main.current?.focus();
    setOpen(false);
    setPicked(true);
    if (k === mine) onClear();
    else onPick(k);
  }

  const label = mine ? `Bỏ ${REACTION_LABELS[mine].toLowerCase()}` : 'Thích';

  return (
    <div
      ref={root}
      className="relative flex flex-1"
      onMouseEnter={() => later(() => setOpen(true), HOVER_OPEN_MS)}
      onMouseLeave={() => later(() => setOpen(false), HOVER_CLOSE_MS)}
    >
      {open && (
        <div
          role="toolbar"
          aria-label="Chọn cảm xúc"
          className="menu-pop absolute bottom-full left-0 z-30 mb-1 flex origin-bottom-left rounded-full bg-raised p-1 shadow-float"
        >
          {REACTION_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-label={REACTION_LABELS[k]}
              aria-pressed={mine === k}
              title={REACTION_LABELS[k]}
              onClick={() => pick(k)}
              onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
              className={`flex h-11 w-11 items-center justify-center rounded-full text-2xl transition-transform duration-(--t-pop) hover:-translate-y-1 hover:scale-[1.22] focus-visible:-translate-y-1 focus-visible:scale-[1.22] ${mine === k ? 'bg-brand-soft' : ''}`}
            >
              <span aria-hidden>{REACTION_EMOJI[k]}</span>
            </button>
          ))}
        </div>
      )}
      <button
        ref={main}
        type="button"
        aria-pressed={!!mine}
        aria-label={label}
        aria-haspopup="true"
        // Không dùng `disabled`: nút đang giữ tiêu điểm mà bị khóa thì tiêu điểm rơi về đầu trang.
        aria-disabled={disabled}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          longPressed.current = false;
          later(() => {
            longPressed.current = true;
            setOpen(true);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={clear}
        onPointerCancel={clear}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          pick(mine ?? 'LIKE');
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
          if (e.key === 'Escape') setOpen(false);
        }}
        className={`${className} w-full select-none [-webkit-touch-callout:none] ${mine ? 'text-info' : 'text-muted'}`}
      >
        <span key={mine} aria-hidden className={`text-xl leading-none ${mine && picked ? 'pop' : ''}`}>
          {mine && mine !== 'LIKE' ? (
            REACTION_EMOJI[mine]
          ) : (
            <ThumbsUp size={20} className={mine ? 'fill-info/25' : undefined} />
          )}
        </span>
        <span aria-hidden>{mine ? REACTION_LABELS[mine] : 'Thích'}</span>
      </button>
    </div>
  );
}

/** Các biểu tượng cảm xúc nhiều nhất, xếp chồng nhẹ như Facebook. */
export function ReactionSummary({ top }: { top: ReactionKind[] }) {
  const kinds = top.length ? top : (['LIKE'] as ReactionKind[]);
  return (
    <span className="flex" aria-hidden>
      {kinds.map((k, i) => (
        <span
          key={k}
          className={`flex h-5 w-5 items-center justify-center rounded-full bg-surface text-sm leading-none ring-2 ring-surface ${i ? '-ml-1' : ''}`}
        >
          {REACTION_EMOJI[k]}
        </span>
      ))}
    </span>
  );
}
