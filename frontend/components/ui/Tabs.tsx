'use client';

import { useEffect, useRef } from 'react';

interface TabItem<T extends string> {
  value: T;
  label: string;
}

/** Hàng tab gạch chân màu accent dưới tab đang chọn (trang cá nhân, lớp, trang). */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Màn hẹp: hàng tab cuộn ngang, nên kéo tab đang chọn vào giữa (mở từ thông báo, hoặc tab nằm khuất bên phải).
  useEffect(() => {
    const box = list.current;
    const active = box?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!box || !active) return;
    const offset = active.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollLeft += offset - (box.clientWidth - active.clientWidth) / 2;
  }, [value]);
  return (
    <div ref={list} role="tablist" aria-label={label} className="no-scrollbar flex overflow-x-auto">
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={`min-h-12 shrink-0 border-b-[3px] px-4 font-semibold ${active ? 'border-accent text-brand' : 'border-transparent text-muted hover:bg-hover'}`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
