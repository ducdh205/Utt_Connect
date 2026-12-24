'use client';

import type { MessageDto } from '@utt/shared';
import { Pin } from 'lucide-react';

/** Thanh tin đã ghim ở đầu khung chat; bấm vào để xem hết. */
export function PinnedBar({
  pinned,
  open,
  onToggle,
  testId,
}: {
  pinned: MessageDto[];
  open: boolean;
  onToggle: () => void;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="flex shrink-0 flex-col bg-accent-soft px-4 text-accent-ink">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 items-center gap-2 text-left"
      >
        <Pin size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-bold">
            Tin đã ghim{pinned.length > 1 ? ` (${pinned.length})` : ''}:{' '}
          </span>
          {pinned[0].body || '[Tệp đính kèm]'}
        </span>
      </button>
      {open && (
        <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto pb-2">
          {pinned.map((m) => (
            <li key={m.id} className="break-words">
              <span className="text-sm font-semibold">{m.sender.name}: </span>
              {m.body || '[Tệp đính kèm]'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
