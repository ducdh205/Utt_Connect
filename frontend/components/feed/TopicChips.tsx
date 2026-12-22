'use client';

import { TOPICS, TOPIC_LABELS, type Topic } from '@utt/shared';

/** Thanh lọc chủ đề cuộn ngang; chip đang chọn nền brand nhạt, chữ brand. */
export function TopicChips({ value, onChange }: { value: Topic | null; onChange: (t: Topic | null) => void }) {
  const chip = (selected: boolean) =>
    `flex min-h-10 shrink-0 items-center rounded-full px-4 font-semibold ${selected ? 'bg-brand-soft text-brand' : 'bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.12)] hover:bg-hover'}`;
  return (
    <div
      role="group"
      aria-label="Lọc theo chủ đề"
      className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"
    >
      <button
        type="button"
        aria-pressed={value === null}
        onClick={() => onChange(null)}
        className={chip(value === null)}
      >
        Tất cả
      </button>
      {TOPICS.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={value === t}
          onClick={() => onChange(t)}
          className={chip(value === t)}
        >
          {TOPIC_LABELS[t]}
        </button>
      ))}
    </div>
  );
}
