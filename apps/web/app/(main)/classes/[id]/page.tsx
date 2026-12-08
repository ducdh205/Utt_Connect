'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';

interface Member {
  id: string;
  name: string;
  studentCode: string | null;
  isLeader: boolean;
}
interface SectionDetail {
  id: string;
  code: string;
  course: { code: string; name: string };
  semester: { name: string };
  lecturer: { id: string; name: string };
}
interface Me {
  id: string;
  role: string;
}

export default function SectionPage() {
  const { id } = useParams<{ id: string }>();
  const [section, setSection] = useState<SectionDetail | null>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'Không tải được thông tin lớp.');

  const loadMembers = useCallback(
    () => apiFetch<{ items: Member[] }>(`/sections/${id}/members`).then((r) => setMembers(r.items)),
    [id],
  );

  useEffect(() => {
    apiFetch<SectionDetail>(`/sections/${id}`).then(setSection).catch(fail);
    loadMembers().catch(fail);
    apiFetch<Me>('/me').then(setMe).catch(() => undefined);
  }, [id, loadMembers]);

  const canManage = !!me && !!section && (me.role === 'ADMIN' || me.id === section.lecturer.id);

  async function toggle(m: Member) {
    setBusyId(m.id);
    setError(null);
    try {
      await apiFetch(`/sections/${id}/leader`, {
        method: 'PATCH',
        body: JSON.stringify({ userId: m.id, isLeader: !m.isLeader }),
      });
      await loadMembers();
    } catch (e) {
      fail(e);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
        Về danh sách lớp
      </Link>
      {error && <ErrorNote>{error}</ErrorNote>}
      {section && (
        <header className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-muted">{section.course.code}</p>
          <h1 className="text-2xl font-bold text-brand">{section.course.name}</h1>
          <p>Lớp {section.code}</p>
          <p className="text-muted">Giảng viên: {section.lecturer.name}</p>
        </header>
      )}
      <h2 className="text-lg font-bold text-brand">Thành viên</h2>
      {members === null && !error && <p className="text-muted">Đang tải...</p>}
      <ul className="flex flex-col gap-2">
        {members?.map((m) => (
          <li
            key={m.id}
            data-testid="member-row"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface p-3"
          >
            <div className="min-w-0">
              <p className="font-semibold text-ink">{m.name}</p>
              {m.studentCode && <p className="text-sm text-muted">{m.studentCode}</p>}
              {m.isLeader && (
                <span className="mt-1 inline-block rounded-lg bg-accent px-2 py-0.5 text-sm font-semibold text-brand">
                  Lớp trưởng
                </span>
              )}
            </div>
            {canManage && (
              <button
                type="button"
                disabled={busyId === m.id}
                onClick={() => void toggle(m)}
                className="min-h-11 rounded-lg border border-brand px-3 font-semibold text-brand disabled:opacity-60"
              >
                {m.isLeader ? 'Bỏ lớp trưởng' : 'Gán lớp trưởng'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
