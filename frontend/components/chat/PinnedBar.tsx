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
    <div data-testid={testId} className="flex shrink-0 flex-col border-b border-line bg-surface px-3 text-ink">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 items-center gap-2 text-left"
      >
        <Pin size={18} aria-hidden className="shrink-0 text-brand" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold text-brand">
            Tin đã ghim{pinned.length > 1 ? ` (${pinned.length})` : ''}:{' '}
          </span>
          {pinned[0].body || '[Tệp đính kèm]'}
        </span>
      </button>
      {open && (
        <ul className="flex flex-col gap-1 pb-2">
          {pinned.map((m) => (
            <li key={m.id} className="break-words">
              <span className="text-sm text-muted">{m.sender.name}: </span>
              {m.body || '[Tệp đính kèm]'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
