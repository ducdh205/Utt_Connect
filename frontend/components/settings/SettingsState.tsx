'use client';

import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { useSettings, type MySettings } from '@/lib/settings';

/** Chờ có lựa chọn thật rồi mới hiện các ô, để không ai tưởng giá trị mặc định là lựa chọn của mình. */
export function SettingsState({ children }: { children: (me: MySettings) => React.ReactNode }) {
  const q = useSettings();
  return (
    <>
      <LoadState compact q={q} label="Đang tải cài đặt…" message="Không tải được cài đặt.">
        <Card className="p-4">
          <TextSkeleton lines={6} />
        </Card>
      </LoadState>
      {q.data && children(q.data)}
    </>
  );
}
