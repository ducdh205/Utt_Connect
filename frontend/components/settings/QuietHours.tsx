'use client';

import { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { useMySetting, type MySettings } from '@/lib/settings';
import { SaveState } from './SaveState';
import { fieldClass } from './SelectSetting';

type Hours = Pick<MySettings, 'quietFrom' | 'quietTo'>;

/** Giờ chưa lưu được vì còn sai. Để ở đây thì rời trang rồi quay lại vẫn còn; tải lại trang thì về giờ đã lưu. */
let unsaved: Hours | null = null;

function problem({ quietFrom, quietTo }: Hours) {
  if (!quietFrom || !quietTo) return 'Chưa lưu. Hãy điền đủ hai giờ, hoặc tắt giờ yên lặng.';
  if (quietFrom === quietTo) return 'Chưa lưu. Giờ bắt đầu và giờ kết thúc phải khác nhau.';
  return null;
}

/** Giờ yên lặng. Ô giờ đổi theo từng số gõ vào nên chỉ lưu khi rời ô, nhấn Enter hoặc rời trang, và khi giờ đã đúng. */
export function QuietHours({ me }: { me: MySettings }) {
  const { value, change, saving, done, error } = useMySetting<keyof Hours>('quietHours', 'Giờ yên lặng', me);
  const [draft, setDraft] = useState(unsaved);
  /** Đang gõ thì chưa nhắc. */
  const [remind, setRemind] = useState(!!unsaved);
  const { quietFrom, quietTo } = draft ?? value;
  const on = !!draft || !!(quietFrom && quietTo);
  const wrong = draft && problem(draft);

  function edit(next: Hours | null) {
    unsaved = next;
    setDraft(next);
  }
  function commit() {
    if (!draft || wrong) return;
    edit(null);
    if (quietFrom !== value.quietFrom || quietTo !== value.quietTo) change({ quietFrom, quietTo });
  }

  // Bấm quay lại khi đang gõ thì ô mất mà không có sự kiện rời ô.
  const latest = useRef(commit);
  useEffect(() => void (latest.current = commit));
  useEffect(() => () => latest.current(), []);

  const input = (label: string, key: keyof Hours) => {
    const now = key === 'quietFrom' ? quietFrom : quietTo;
    return (
      <label className="flex min-w-0 flex-1 basis-36 flex-col gap-1">
        <span className="text-sm text-muted">{label}</span>
        <input
          type="time"
          value={now ?? ''}
          aria-invalid={remind && !!wrong && (!now || !!(quietFrom && quietTo))}
          aria-describedby="quiet-error"
          onChange={(e) => {
            setRemind(false);
            edit({ quietFrom, quietTo, [key]: e.target.value || null });
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            setRemind(true);
            commit();
          }}
          className={fieldClass}
        />
      </label>
    );
  };
  return (
    <Card as="section" aria-labelledby="quiet-title" data-testid="quiet-hours" className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="quiet-title" className="text-lg font-bold text-brand">
          Giờ yên lặng
        </h2>
        <SaveState saving={saving} done={done && !draft} />
      </div>
      <p id="quiet-hint" className="text-muted">
        Trong giờ này không có gì báo ra màn hình. Nhắc hạn nộp sẽ báo khi hết giờ, trừ khi lúc đó đã quá hạn.
      </p>
      <label className="flex min-h-11 items-center gap-3 self-start pr-3 font-semibold">
        <input
          type="checkbox"
          role="switch"
          aria-describedby="quiet-hint"
          checked={on}
          onChange={(e) => {
            edit(null);
            change(e.target.checked ? { quietFrom: '22:00', quietTo: '06:00' } : { quietFrom: null, quietTo: null });
          }}
          className="h-5 w-5 shrink-0 accent-brand"
        />
        Bật giờ yên lặng
      </label>
      {on && (
        <div
          role="group"
          aria-label="Giờ yên lặng, giờ Việt Nam"
          onBlur={(e) => {
            // Mới sửa một ô rồi sang ô kia thì chưa nhắc.
            if (!e.currentTarget.contains(e.relatedTarget)) setRemind(true);
            commit();
          }}
          className="flex flex-col gap-1"
        >
          <div className="flex flex-wrap gap-3">
            {input('Từ', 'quietFrom')}
            {input('Đến', 'quietTo')}
          </div>
          <p className="text-sm text-muted">Tính theo giờ Việt Nam.</p>
        </div>
      )}
      <div id="quiet-error">
        {remind && wrong ? <ErrorNote>{wrong}</ErrorNote> : error && !draft && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Card>
  );
}
