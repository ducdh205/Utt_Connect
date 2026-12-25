'use client';

import { MESSAGE_POLICY, PolicySelect } from '@/components/settings/PolicySelect';
import { SettingsState } from '@/components/settings/SettingsState';

export default function PrivacyPage() {
  const [field, label] = MESSAGE_POLICY;
  return (
    <SettingsState>
      {(me) => (
        <div className="flex flex-col gap-4">
          <PolicySelect
            field={field}
            label={label}
            hint="Những người này vẫn nhắn được: giảng viên đang hoặc từng dạy bạn, người đã có cuộc trò chuyện với bạn, người xem tin bán ở Chợ và bài ở Cộng đồng của bạn. Muốn dừng hẳn một người thì chặn người đó."
            me={me}
          />
          <PolicySelect
            field="profilePolicy"
            label="Ai được xem hồ sơ của bạn"
            hint="Bài bạn đăng ở bảng tin và hội nhóm vẫn hiện như thường."
            me={me}
          />
        </div>
      )}
    </SettingsState>
  );
}
