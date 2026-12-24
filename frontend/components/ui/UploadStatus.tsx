'use client';

import { useLayoutEffect, useRef } from 'react';
import { Button } from './Button';

/** Tiến độ tải tệp lên và nút ngừng; `percent` null là không tải. Trình đọc màn hình chỉ nghe câu, không nghe từng phần trăm. */
export function UploadStatus({ percent, onCancel }: { percent: number | null; onCancel: () => void }) {
  const busy = percent !== null;
  /** Nút đã bắt đầu lượt tải; nút này bị khóa trong lúc tải. */
  const starter = useRef<Element>(null);
  const stopped = useRef(false);
  useLayoutEffect(() => {
    if (busy) starter.current = document.activeElement;
    // "Ngừng tải" vừa biến mất: trả tiêu điểm, không để rơi về đầu trang.
    else if (stopped.current && starter.current instanceof HTMLElement) starter.current.focus();
    stopped.current = false;
  }, [busy]);
  const sending = percent !== null && percent < 100;
  const text = sending ? 'Đang tải lên…' : 'Đang xử lý…';
  return (
    <div className={percent === null ? 'contents' : 'flex items-center gap-3'}>
      {/* Vùng aria-live riêng: trong hộp thoại, vùng chung ở layout gốc bị khóa nên trình đọc không nghe thấy. */}
      <div aria-live="polite" className={percent === null ? 'sr-only' : 'flex flex-1 flex-col gap-1 text-sm text-muted'}>
        {percent !== null && (
          <>
            <span className="sr-only">{text}</span>
            <span aria-hidden>
              {text}
              {sending && ` ${percent}%`}
            </span>
            <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-hover">
              <span
                className="block h-full origin-left bg-brand transition-transform"
                style={{ transform: `scaleX(${percent / 100})` }}
              />
            </span>
          </>
        )}
      </div>
      {percent !== null && (
        <Button variant="quiet" onClick={() => {
            stopped.current = true;
            onCancel();
          }}>
          Ngừng tải
        </Button>
      )}
    </div>
  );
}
