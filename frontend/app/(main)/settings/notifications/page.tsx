'use client';

import { GroupNotifyList } from '@/components/settings/GroupNotify';
import { NotifyLevels } from '@/components/settings/NotifyLevels';
import { PushToggle } from '@/components/settings/PushToggle';
import { QuietHours } from '@/components/settings/QuietHours';
import { SettingsState } from '@/components/settings/SettingsState';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { useNotifySettings } from '@/lib/notify-settings';

export default function NotificationSettingsPage() {
  const q = useNotifySettings();
  return (
    <div className="flex flex-col gap-4">
      <PushToggle />
      <LoadState compact q={q} label="Đang tải các mức thông báo…" message="Không tải được các mức thông báo.">
        <Card className="p-4">
          <TextSkeleton lines={12} />
        </Card>
      </LoadState>
      {q.data && <NotifyLevels levels={q.data.levels} />}
      <SettingsState>{(me) => <QuietHours me={me} />}</SettingsState>
      {/* Cuối trang, vì có thể rất dài. */}
      {q.data && <GroupNotifyList {...q.data} />}
    </div>
  );
}
