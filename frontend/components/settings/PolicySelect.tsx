'use client';

import { useId } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { POLICY_LABELS, useMySetting, type MySettings, type Policy } from '@/lib/settings';
import { SaveState } from './SaveState';

/** Tên trường và nhãn của ô "Ai được nhắn tin", danh sách mục cũng đọc ô này. */
export const MESSAGE_POLICY = ['messagePolicy', 'Ai được nhắn tin cho bạn'] as const;

export const fieldClass = 'min-h-11 w-full rounded-lg border border-field bg-surface px-3 text-base text-ink';

/** Ô chọn một trong ba mức riêng tư, đổi là lưu ngay. */
export function PolicySelect({
  field,
  label,
  hint,
  me,
}: {
  field: 'messagePolicy' | 'profilePolicy';
  label: string;
  hint: string;
  me: MySettings;
}) {
  const id = useId();
  const { value, change, saving, done, error } = useMySetting<typeof field>(field, label, me);
  return (
    <Card data-testid="setting" className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <SaveState saving={saving} done={done} />
      </div>
      <select
        id={id}
        aria-describedby={`${id}-hint`}
        value={value[field]}
        onChange={(e) => change({ [field]: e.target.value as Policy } as Pick<MySettings, typeof field>)}
        className={fieldClass}
      >
        {(Object.keys(POLICY_LABELS) as Policy[]).map((p) => (
          <option key={p} value={p}>
            {POLICY_LABELS[p]}
          </option>
        ))}
      </select>
      {error && <ErrorNote>{error}</ErrorNote>}
      <p id={`${id}-hint`} className="text-sm text-muted">
        {hint}
      </p>
    </Card>
  );
}
