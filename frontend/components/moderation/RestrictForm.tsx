'use client';

import { RESTRICTION_FEATURES, RESTRICTION_LABELS, type RestrictionFeature } from '@utt/shared';
import { useState } from 'react';
import { buttonClass, fieldClass } from './common';

const DURATIONS = [
  { label: '1 giờ', hours: 1 },
  { label: '1 ngày', hours: 24 },
  { label: '3 ngày', hours: 72 },
  { label: '7 ngày', hours: 168 },
  { label: '30 ngày', hours: 720 },
];

export interface RestrictInput {
  feature: RestrictionFeature;
  durationHours: number;
  hide: boolean;
}

/** Chọn tính năng và thời gian hạn chế tác giả của nội dung bị báo cáo. */
export function RestrictForm({
  canHide,
  busy,
  hidden,
  onSubmit,
}: {
  canHide: boolean;
  busy: boolean;
  hidden: boolean;
  onSubmit: (input: RestrictInput) => void;
}) {
  const [feature, setFeature] = useState<RestrictionFeature>('POST');
  const [hours, setHours] = useState(24);
  const [alsoHide, setAlsoHide] = useState(true);

  // Ẩn chứ không gỡ khỏi trang, để mở lại vẫn còn lựa chọn cũ.
  if (hidden) return null;
  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ feature, durationHours: hours, hide: canHide && alsoHide });
      }}
    >
      <label className="flex flex-col gap-1">
        <span>Hạn chế</span>
        <select
          value={feature}
          onChange={(e) => setFeature(e.target.value as RestrictionFeature)}
          className={fieldClass}
        >
          {RESTRICTION_FEATURES.map((f) => (
            <option key={f} value={f}>
              {RESTRICTION_LABELS[f]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span>Trong</span>
        <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className={fieldClass}>
          {DURATIONS.map((d) => (
            <option key={d.hours} value={d.hours}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      {canHide && (
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={alsoHide}
            onChange={(e) => setAlsoHide(e.target.checked)}
            className="size-5"
          />
          <span>Đồng thời ẩn nội dung này</span>
        </label>
      )}
      <button type="submit" disabled={busy} className={`${buttonClass} bg-accent text-on-accent`}>
        Áp dụng hạn chế
      </button>
    </form>
  );
}
