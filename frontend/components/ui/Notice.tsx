'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { onNotify, type Message } from '@/lib/notice';
import { ErrorNote } from './ErrorNote';

const DONE_MS = 8000;

/** Câu báo nổi do notify() và notifyDone() gửi tới. Lỗi thì ở lại tới khi người dùng đóng. Đặt một lần ở khung trang. */
export function Notice() {
  const [message, setMessage] = useState<Message | null>(null);
  useEffect(() => onNotify(setMessage), []);
  useEffect(() => {
    if (!message?.done) return;
    const t = setTimeout(() => setMessage(null), DONE_MS);
    return () => clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <div
      data-testid="notice"
      // Nằm trên nút "+" của Chợ và Cộng đồng (cao 56px, cách đáy 80px).
      className="fixed inset-x-4 bottom-[calc(144px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md items-center gap-2 rounded-2xl bg-raised p-3 shadow-float"
    >
      <div className="min-w-0 flex-1">
        {message.done ? (
          <p role="status" className="px-1 break-words text-ink">
            {message.text}
          </p>
        ) : (
          <ErrorNote>{message.text}</ErrorNote>
        )}
      </div>
      <button
        type="button"
        aria-label="Đóng"
        onClick={() => setMessage(null)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover"
      >
        <X size={20} aria-hidden />
      </button>
    </div>
  );
}
