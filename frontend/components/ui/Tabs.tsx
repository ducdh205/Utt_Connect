'use client';

import { useEffect, useRef } from 'react';
import { useSlider } from '@/lib/slider';

interface TabItem<T extends string> {
  value: T;
  label: string;
}

/**
 * Hàng tab có vạch brand trượt dưới tab đang chọn (trang cá nhân, hội nhóm, cộng đồng). Phím trái, phải, Home, End
 * chuyển tab. Có `panelId` và `idPrefix` thì tab và khung nội dung trỏ tới nhau cho trình đọc màn hình.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  panelId,
  idPrefix,
}: {
  items: TabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  panelId?: string;
  /** id của từng tab là `<idPrefix>-<value>`. */
  idPrefix?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const line = useSlider(list, value);
  // Màn hẹp: hàng tab cuộn ngang, nên kéo tab đang chọn vào giữa khi đổi tab và khi hàng đổi cỡ (mới mở, xoay máy).
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      const active = box.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!active) return;
      const offset = active.getBoundingClientRect().left - box.getBoundingClientRect().left;
      box.scrollLeft += offset - (box.clientWidth - active.clientWidth) / 2;
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [value]);

  function onKeyDown(e: React.KeyboardEvent) {
    const tabs = [...(list.current?.querySelectorAll<HTMLElement>('[role=tab]') ?? [])];
    // Tính từ tab đang có tiêu điểm: nhấn nhanh thì `value` chưa kịp đổi.
    const i = tabs.findIndex((t) => t === e.target);
    const last = items.length - 1;
    const next = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(items[next].value);
    tabs[next].focus();
  }

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="no-scrollbar relative flex overflow-x-auto"
    >
      {items.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            id={idPrefix && `${idPrefix}-${t.value}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={`min-h-12 shrink-0 px-4 font-semibold transition-colors ${active ? 'text-brand' : 'text-muted hover:bg-hover'}`}
          >
            {t.label}
          </button>
        );
      })}
      {/* Rộng 100px rồi co giãn bằng scaleX, để cả chỗ lẫn bề rộng đều chỉ động transform. */}
      <span
        aria-hidden
        data-testid="tab-line"
        style={{ ...line, width: 100, transform: `${line.transform} scaleX(${Number(line.width) / 100})` }}
        className="pointer-events-none absolute bottom-0 left-0 h-[3px] origin-left bg-brand transition-transform duration-[380ms] ease-out"
      />
    </div>
  );
}
