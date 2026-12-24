'use client';

import type { PersonDto, SocialGroupDto } from '@utt/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { PersonRow } from '@/components/ui/PersonRow';
import { SearchField } from '@/components/ui/SearchField';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/debounce';
import { useModalDialog } from '@/lib/dialog';
import { usePeople } from '@/lib/people';

/** Tìm người theo tên hoặc mã sinh viên rồi mời vào nhóm. */
export function InviteDialog({ group, onClose }: { group: SocialGroupDto; onClose: () => void }) {
  const ref = useModalDialog(true);
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const people = usePeople(term);

  async function invite(p: PersonDto) {
    setError(null);
    setBusy(p.id);
    try {
      await apiFetch(`/groups/${group.id}/invites`, { method: 'POST', body: JSON.stringify({ userId: p.id }) });
      setInvited((s) => new Set(s).add(p.id));
    } catch (e) {
      setError(errorMessage(e, 'Không mời được người này.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog ref={ref} aria-label="Mời vào nhóm" onClose={onClose} className="modal">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-brand">Mời vào nhóm</h2>
        <SearchField
          label="Tìm người để mời"
          placeholder="Tên hoặc mã sinh viên"
          value={q}
          onChange={setQ}
          className="bg-hover"
        />
        {error && <ErrorNote>{error}</ErrorNote>}
        {term && (
          <LoadState compact q={people} label="Đang tìm…" message="Không tìm được.">
            <RowSkeleton rows={2} />
          </LoadState>
        )}
        {people.data?.items.length === 0 && <p className="text-muted">Không tìm thấy ai.</p>}
        <ul aria-label="Kết quả tìm" className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto">
          {people.data?.items.map((p) => (
            <PersonRow key={p.id} user={p} detail={[p.studentCode, p.department].filter(Boolean).join(' · ')}>
              {invited.has(p.id) ? (
                <span className="px-2 font-semibold text-muted">Đã mời</span>
              ) : (
                <Button
                  busy={busy === p.id}
                  busyLabel=""
                  disabled={!!busy}
                  aria-label={`Mời ${p.name}`}
                  onClick={() => void invite(p)}
                >
                  Mời
                </Button>
              )}
            </PersonRow>
          ))}
        </ul>
        <Button variant="outline" onClick={() => ref.current?.close()}>
          Xong
        </Button>
      </div>
    </dialog>
  );
}
