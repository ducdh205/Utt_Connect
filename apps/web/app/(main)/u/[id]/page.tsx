'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';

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
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    <article className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
      <h1 className="text-2xl font-bold text-brand">{profile.name}</h1>
      <p>{ROLE_LABELS[profile.role]}</p>
      {profile.department && <p className="text-sm text-muted">{profile.department.name}</p>}
    </article>
  );
}
