'use client';

import type { ConversationDto, PersonDto } from '@utt/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';

export default function PeoplePage() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<PersonDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!q.trim()) {
      setPeople(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      apiFetch<{ items: PersonDto[] }>(`/search/people?q=${encodeURIComponent(q.trim())}`)
        .then((r) => live && (setPeople(r.items), setError(null)))
        .catch((e: unknown) => live && setError(e instanceof ApiError ? e.message : 'Không tìm được.'));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  async function message(p: PersonDto) {
    setBusyId(p.id);
    setError(null);
    try {
      const conv = await apiFetch<ConversationDto>('/conversations/direct', { method: 'POST', body: JSON.stringify({ userId: p.id }) });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Không mở được hội thoại.');
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Tìm người</h1>
      <input
        type="search"
        aria-label="Tìm theo tên, mã sinh viên hoặc mã lớp"
        placeholder="Tên, mã sinh viên hoặc mã lớp..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink"
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {people?.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
      <ul className="flex flex-col gap-2">
        {people?.map((p) => (
          <li key={p.id} data-testid="person" className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-brand">{p.name}</span>
              <span className="block truncate text-sm text-muted">
                {[p.role === 'LECTURER' ? 'Giảng viên' : p.role === 'STUDENT' ? 'Sinh viên' : null, p.studentCode, p.department].filter(Boolean).join(' · ')}
              </span>
            </span>
            <button type="button" disabled={busyId === p.id} onClick={() => void message(p)} className="min-h-11 rounded-lg bg-accent px-4 font-bold text-brand disabled:opacity-50">
              Nhắn tin
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
