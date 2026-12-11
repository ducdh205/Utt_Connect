'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BadgeChips } from '@/components/community/BadgeChips';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';

interface Profile {
  id: string;
  name: string;
  role: 'STUDENT' | 'LECTURER' | 'MODERATOR' | 'ADMIN';
  department: { id: string; name: string } | null;
}

const ROLE_LABELS: Record<Profile['role'], string> = {
  STUDENT: 'Sinh viên',
  LECTURER: 'Giảng viên',
  MODERATOR: 'Điều hành viên',
  ADMIN: 'Quản trị viên',
};

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { data: me } = useMe();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    apiFetch<Profile>(`/users/${encodeURIComponent(id)}`)
      .then(setProfile)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Không tải được hồ sơ.'));
  }, [id]);

  if (error) {
    return (
      <p role="alert" className="rounded-lg border border-line bg-surface p-4">
        {error}
      </p>
    );
  }
  if (!profile) return <p className="text-muted">Đang tải...</p>;
  return (
    <article className="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl font-bold text-brand">{profile.name}</h1>
        <p>{ROLE_LABELS[profile.role]}</p>
        {profile.department && <p className="text-sm text-muted">{profile.department.name}</p>}
        <BadgeChips userId={profile.id} />
        {blocked && <p role="status">Bạn đã chặn người này.</p>}
      </div>
      {me && me.id !== profile.id && !blocked && (
        <SafetyMenu
          className="-mt-2 -mr-2 shrink-0"
          targetType="USER"
          targetId={profile.id}
          noun="người dùng"
          block={{ userId: profile.id, name: profile.name }}
          onBlocked={() => setBlocked(true)}
        />
      )}
    </article>
  );
}
