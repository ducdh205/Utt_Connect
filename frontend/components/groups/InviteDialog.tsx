'use client';

import { useQuery } from '@tanstack/react-query';
import type { Page, PersonDto, SocialGroupDto } from '@utt/shared';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/debounce';
import { useModalDialog } from '@/lib/dialog';
import { PersonRow } from './MemberList';

/** Tìm người theo tên hoặc mã sinh viên rồi mời vào nhóm. */
export function InviteDialog({ group, onClose }: { group: SocialGroupDto; onClose: () => void }) {
  const ref = useModalDialog(true);
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ['search', 'people', term],
    queryFn: () => apiFetch<Page<PersonDto>>(`/search/people?q=${encodeURIComponent(term)}`),
    enabled: !!term,
  });

  async function invite(p: PersonDto) {
    setError(null);
    try {
      await apiFetch(`/groups/${group.id}/invites`, { method: 'POST', body: JSON.stringify({ userId: p.id }) });
      setInvited((s) => new Set(s).add(p.id));
    } catch (e) {
      setError(errorMessage(e, 'Không mời được người này.'));
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label="Mời vào nhóm"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Mời vào nhóm</h2>
        <label className="flex items-center gap-2 rounded-full bg-hover px-3">
          <Search size={18} aria-hidden className="text-muted" />
          <input
            type="search"
            aria-label="Tìm người để mời"
            placeholder="Tên hoặc mã sinh viên"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base focus:outline-none"
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        {people.isError && <ErrorNote>{errorMessage(people.error, 'Không tìm được.')}</ErrorNote>}
        {people.data?.items.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
        <ul aria-label="Kết quả tìm" className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto">
          {people.data?.items.map((p) => (
            <PersonRow key={p.id} user={p} detail={[p.studentCode, p.department].filter(Boolean).join(' · ')}>
              {invited.has(p.id) ? (
                <span className="px-2 font-semibold text-muted">Đã mời</span>
              ) : (
                <button
                  type="button"
                  aria-label={`Mời ${p.name}`}
                  onClick={() => void invite(p)}
                  className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent"
                >
                  Mời
                </button>
              )}
            </PersonRow>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          className="min-h-11 rounded-lg border border-brand bg-surface px-4 font-bold text-brand"
        >
          Xong
        </button>
      </div>
    </dialog>
  );
}
