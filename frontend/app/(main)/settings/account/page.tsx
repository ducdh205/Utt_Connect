'use client';

import Link from 'next/link';
import { RestrictionNotice } from '@/components/settings/RestrictionNotice';
import { SettingsState } from '@/components/settings/SettingsState';
import { Card } from '@/components/ui/Card';
import { LoadState } from '@/components/ui/LoadState';
import { ROLE_LABELS } from '@/lib/labels';
import { useProfile } from '@/lib/people';
import type { MySettings } from '@/lib/settings';

/** Thông tin do trường quản lý, chỉ xem. */
function AccountInfo({ me }: { me: MySettings }) {
  // Tên khoa chỉ có ở hồ sơ.
  const profile = useProfile(me.id);
  const rows = [
    ['Họ tên', me.name],
    ['Email', me.email],
    ['Mã sinh viên', me.studentCode],
    ['Khoa', profile.data?.department?.name],
    ['Vai trò', ROLE_LABELS[me.role]],
  ];
  return (
    <Card className="flex flex-col gap-4 p-4">
      <dl data-testid="account-info" className="flex flex-col gap-3">
        {rows.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-semibold break-words text-ink">{value}</dd>
              </div>
            ),
        )}
      </dl>
      <LoadState compact q={profile} label="Đang tải tên khoa…" message="Không tải được tên khoa." />
      <p className="text-sm text-muted">Thông tin sai thì báo quản trị viên của trường.</p>
      <Link
        href={`/u/${me.id}`}
        className="flex min-h-11 items-center justify-center rounded-lg border border-brand px-4 text-center font-bold text-brand"
      >
        Sửa trang cá nhân
      </Link>
    </Card>
  );
}

export default function AccountPage() {
  return (
    <div className="flex flex-col gap-4">
      <RestrictionNotice />
      <SettingsState>{(me) => <AccountInfo me={me} />}</SettingsState>
    </div>
  );
}
