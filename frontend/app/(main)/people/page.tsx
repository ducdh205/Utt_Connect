'use client';

import type { ConversationDto, PersonDto } from '@utt/shared';
import { MessageCircle } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { PersonRow } from '@/components/ui/PersonRow';
import { SearchField } from '@/components/ui/SearchField';
import { RowSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/debounce';
import { personDetail, usePeople } from '@/lib/people';

function People() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  // Tìm lại từ ô tìm kiếm ở menu trái khi đang ở sẵn trang này.
  useEffect(() => {
    const v = params.get('q');
    if (v !== null) setQ(v);
  }, [params]);
  const term = useDebounced(q.trim());
  const people = usePeople(term);
  const items = people.data?.items ?? [];
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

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
      <SearchField
        label="Tìm theo tên, mã sinh viên hoặc mã lớp"
        placeholder="Tên, mã sinh viên hoặc mã lớp..."
        value={q}
        onChange={setQ}
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {term && (
        <LoadState q={people} label="Đang tìm…" message="Không tìm được.">
          <Card>
            <RowSkeleton />
          </Card>
        </LoadState>
      )}
      {people.data && items.length === 0 && (
        <EmptyState title="Không tìm thấy ai." hint="Thử gõ ngắn hơn, hoặc tìm bằng mã sinh viên, mã lớp." />
      )}
      {items.length > 0 && (
        <Card as="section" className="px-4 py-2">
          <ul className="flex flex-col divide-y divide-line">
            {items.map((p) => (
              <PersonRow key={p.id} user={p} detail={personDetail(p)}>
                <Button
                  variant="quiet"
                  busy={busyId === p.id}
                  busyLabel=""
                  disabled={!!busyId}
                  onClick={() => void message(p)}
                >
                  <MessageCircle size={18} aria-hidden />
                  Nhắn tin
                </Button>
              </PersonRow>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

export default function PeoplePage() {
  return (
    <Suspense fallback={<Skeleton className="h-11 w-full rounded-full" />}>
      <People />
    </Suspense>
  );
}
