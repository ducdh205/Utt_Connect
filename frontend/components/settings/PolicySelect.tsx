'use client';

import { Card } from '@/components/ui/Card';
import { POLICY_LABELS, useMySetting, type MySettings, type Policy } from '@/lib/settings';
import { SelectSetting } from './SelectSetting';

/** Tên trường và nhãn của ô "Ai được nhắn tin", danh sách mục cũng đọc ô này. */
export const MESSAGE_POLICY = ['messagePolicy', 'Ai được nhắn tin cho bạn'] as const;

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
  const setting = useMySetting<typeof field>(field, label, me);
  return (
    <Card className="p-4">
      <SelectSetting
        label={label}
        hint={hint}
        options={Object.keys(POLICY_LABELS) as Policy[]}
        labels={POLICY_LABELS}
        value={setting.value[field]}
        onChange={(v) => setting.change({ [field]: v } as Pick<MySettings, typeof field>)}
        setting={setting}
      />
    </Card>
  );
}
