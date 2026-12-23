'use client';

import type { ConversationDto, PersonDto } from '@utt/shared';
import { MessageCircle, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

const ROLE_SHORT: Record<string, string | null> = {
  LECTURER: 'Giảng viên',
  STUDENT: 'Sinh viên',
  MODERATOR: null,
  ADMIN: null,
};

function People() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  // Tìm lại từ ô tìm kiếm trên thanh trên khi đang ở sẵn trang này.
  useEffect(() => {
    const v = params.get('q');
    if (v !== null) setQ(v);
  }, [params]);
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
        .catch((e: unknown) => live && setError(errorMessage(e, 'Không tìm được.')));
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
      const conv = await apiFetch<ConversationDto>('/conversations/direct', {
        method: 'POST',
        body: JSON.stringify({ userId: p.id }),
      });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setError(errorMessage(e, 'Không mở được hội thoại.'));
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Tìm người</h1>
      <label className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 focus-within:ring-2 focus-within:ring-info">
        <Search size={18} aria-hidden className="text-muted" />
        <input
          type="search"
          aria-label="Tìm theo tên, mã sinh viên hoặc mã lớp"
          placeholder="Tên, mã sinh viên hoặc mã lớp..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 flex-1 bg-transparent text-base text-ink focus:outline-none"
        />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      {people?.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
      {people && people.length > 0 && (
        <Card as="section" className="p-2">
          <ul className="flex flex-col">
            {people.map((p) => (
              <li key={p.id} data-testid="person" className="flex items-center gap-3 rounded-lg p-2 hover:bg-hover">
                <Link href={`/u/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={p.name} id={p.id} src={p.avatarUrl} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{p.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {[ROLE_SHORT[p.role], p.studentCode, p.department].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => void message(p)}
                  className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
                >
                  <MessageCircle size={18} aria-hidden />
                  Nhắn tin
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

export default function PeoplePage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <People />
    </Suspense>
  );
}
