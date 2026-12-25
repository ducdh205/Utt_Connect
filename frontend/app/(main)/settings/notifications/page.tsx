'use client';

import { PushToggle } from '@/components/settings/PushToggle';
import { QuietHours } from '@/components/settings/QuietHours';
import { SettingsState } from '@/components/settings/SettingsState';

export default function NotificationSettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PushToggle />
      <SettingsState>{(me) => <QuietHours me={me} />}</SettingsState>
    </div>
  );
}
