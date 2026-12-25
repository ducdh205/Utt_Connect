'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { useMySetting, type MySettings } from '@/lib/settings';
import { fieldClass } from './PolicySelect';
import { SaveState } from './SaveState';

type Hours = Pick<MySettings, 'quietFrom' | 'quietTo'>;

/** Giờ yên lặng. Ô giờ đổi theo từng số gõ vào nên chỉ lưu khi rời ô hoặc nhấn Enter, và khi đủ cả hai đầu. */
export function QuietHours({ me }: { me: MySettings }) {
  const { value, change, saving, done, error } = useMySetting<keyof Hours>('quietHours', 'Giờ yên lặng', me);
  const [draft, setDraft] = useState<Hours | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const { quietFrom, quietTo } = draft ?? value;

  /** `leaving`: đã rời cả hai ô. Mới điền một ô rồi sang ô kia thì chưa nhắc. */
  function commit(leaving: boolean) {
    if (!draft) return;
    if (!quietFrom !== !quietTo) return setIncomplete(leaving);
    setIncomplete(false);
    setDraft(null);
    if (quietFrom !== value.quietFrom || quietTo !== value.quietTo) change({ quietFrom, quietTo });
  }

  const input = (label: string, key: keyof Hours) => (
    <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <input
        type="time"
        value={(key === 'quietFrom' ? quietFrom : quietTo) ?? ''}
        onChange={(e) => setDraft({ quietFrom, quietTo, [key]: e.target.value || null })}
        onKeyDown={(e) => e.key === 'Enter' && commit(true)}
        className={fieldClass}
      />
    </label>
  );
  return (
    <Card data-testid="setting" className="p-4">
      <fieldset
        onBlur={(e) => commit(!e.currentTarget.contains(e.relatedTarget))}
        className="flex min-w-0 flex-col gap-2"
      >
        <legend className="mb-2 text-lg font-bold text-brand">Giờ yên lặng (giờ Việt Nam)</legend>
        <div className="flex flex-wrap gap-3">
          {input('Từ', 'quietFrom')}
          {input('Đến', 'quietTo')}
        </div>
        <SaveState saving={saving} done={done && !draft} />
        {incomplete ? (
          <ErrorNote>Chưa lưu. Hãy điền cả hai ô Từ và Đến, hoặc để trống cả hai để tắt giờ yên lặng.</ErrorNote>
        ) : (
          error && <ErrorNote>{error}</ErrorNote>
        )}
      </fieldset>
    </Card>
  );
}
