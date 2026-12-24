import { type RefObject, useLayoutEffect } from 'react';

/** Ô nhập nhiều dòng tự cao lên theo chữ; cao tới đâu thì cuộn là do lớp max-h của ô đó. */
export function useAutoHeight(ref: RefObject<HTMLTextAreaElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, text]);
}
