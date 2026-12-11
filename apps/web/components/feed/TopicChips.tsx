'use client';

import { TOPICS, TOPIC_LABELS, type Topic } from '@utt/shared';

/** Thanh lọc chủ đề cuộn ngang; chip đang chọn nền accent, chữ brand. */
export function TopicChips({ value, onChange }: { value: Topic | null; onChange: (t: Topic | null) => void }) {
  const chip = (selected: boolean) =>
    `flex min-h-11 shrink-0 items-center rounded-full px-4 ${selected ? 'bg-accent font-bold text-brand' : 'border border-line bg-surface text-ink'}`;
  return (
    <div role="group" aria-label="Lọc theo chủ đề" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      <button type="button" aria-pressed={value === null} onClick={() => onChange(null)} className={chip(value === null)}>
        Tất cả
      </button>
      {TOPICS.map((t) => (
        <button key={t} type="button" aria-pressed={value === t} onClick={() => onChange(t)} className={chip(value === t)}>
          {TOPIC_LABELS[t]}
        </button>
      ))}
    </div>
  );
}
