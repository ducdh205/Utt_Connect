import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';

/** Vị trí và bề rộng của viên (hoặc vạch) chỉ mục đang chọn trong hàng hoặc cột `box`; `box` phải là phần tử định vị. */
export function useSlider(box: RefObject<HTMLElement | null>, activeKey: string): CSSProperties {
  // Chưa đo được thì ẩn hẳn, nhờ vậy lần hiện đầu tiên không trượt từ mép trái vào.
  const [style, setStyle] = useState<CSSProperties>({ display: 'none' });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector('[aria-selected=true], [aria-current=page]')?.getBoundingClientRect();
      if (!active) return setStyle({ display: 'none' });
      const at = el.getBoundingClientRect();
      const x = active.left - at.left + el.scrollLeft;
      setStyle({ transform: `translate(${x}px, ${active.top - at.top}px)`, width: active.width });
    };
    measure();
    // Phông tải xong, số đếm trong tab đổi hay xoay máy đều làm tab đổi cỡ.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [box, activeKey]);
  return style;
}
