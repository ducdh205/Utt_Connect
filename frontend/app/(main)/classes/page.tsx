'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { RosterImport } from '@/components/classes/RosterImport';
import { apiFetch, errorMessage } from '@/lib/api';

interface Section {
  id: string;
  code: string;
  course: { code: string; name: string };
  semester: { name: string };
  lecturer: { name: string };
  studentCount: number;
  isLecturer: boolean;
  isLeader: boolean;
}

export default function ClassesPage() {
  const [sections, setSections] = useState<Section[] | null>(null);
  const [role, setRole] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<{ items: Section[] }>('/sections')
      .then((r) => setSections(r.items))
      .catch((e: unknown) => setError(errorMessage(e, 'Không tải được danh sách lớp.')));
  }, []);

  useEffect(() => {
    load();
    apiFetch<{ role: string }>('/me')
      .then((me) => setRole(me.role))
      .catch(() => undefined);
  }, [load]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Lớp học</h1>
      {error && <ErrorNote>{error}</ErrorNote>}
      {sections === null && !error && <p className="text-muted">Đang tải...</p>}
      {sections?.length === 0 && <p className="text-muted">Bạn chưa thuộc lớp học phần nào.</p>}
      <ul className="flex flex-col gap-3">
        {sections?.map((s) => (
          <li key={s.id}>
            <article
              data-testid="section-card"
              className="rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
            >
              <p className="text-sm text-muted">{s.course.code}</p>
              <h2 className="text-lg font-bold text-brand">
                <Link href={`/classes/${s.id}`} className="flex min-h-11 items-center underline">
                  {s.course.name}
                </Link>
              </h2>
              <p>Lớp {s.code}</p>
              <p className="text-muted">Giảng viên: {s.lecturer.name}</p>
              <p className="text-muted">
                {s.studentCount} sinh viên{s.isLeader ? ' · Bạn là lớp trưởng' : ''}
              </p>
            </article>
          </li>
        ))}
      </ul>
      {role === 'LECTURER' && <RosterImport onApplied={load} />}
    </section>
  );
}
