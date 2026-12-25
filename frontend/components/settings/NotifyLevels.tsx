'use client';

import {
  NOTIFY_CATEGORIES,
  NOTIFY_LEVEL_LABELS,
  NOTIFY_RULES,
  type NotifyCategory,
  type NotifyLevel,
  type NotifySettingsDto,
} from '@utt/shared';
import { Card } from '@/components/ui/Card';
import { useNotifyLevel } from '@/lib/notify-settings';
import { SelectSetting } from './SelectSetting';

/** Mức nhận từng loại thông báo, áp dụng cho mọi máy. */
export function NotifyLevels({ levels }: { levels: NotifySettingsDto['levels'] }) {
  return (
    <Card as="section" aria-labelledby="notify-levels" className="flex flex-col gap-4 p-4">
      <div>
        <h2 id="notify-levels" className="text-lg font-bold text-brand">
          Theo loại
        </h2>
        <p className="text-muted">Tắt: không báo, và cũng không có trong mục Thông báo.</p>
      </div>
      {NOTIFY_CATEGORIES.map((c) => (
        <LevelSelect key={c} category={c} saved={levels[c]} />
      ))}
    </Card>
  );
}

function LevelSelect({ category, saved }: { category: NotifyCategory; saved: NotifyLevel }) {
  const { label, hint, levels } = NOTIFY_RULES[category];
  const setting = useNotifyLevel(category, saved);
  return (
    <SelectSetting
      label={label}
      hint={
        <>
          {hint}
          {!levels.includes('OFF') && ' Không tắt hẳn được, để bạn không lỡ việc học.'}
          {category === 'MESSAGE' && ' Tắt thì tin nhắn vẫn tới, chỉ là không báo ra màn hình.'}
        </>
      }
      options={levels}
      labels={NOTIFY_LEVEL_LABELS}
      value={setting.value}
      onChange={setting.change}
      setting={setting}
    />
  );
}
