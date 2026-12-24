'use client';

import { useQuery } from '@tanstack/react-query';
import type { GroupDto, GroupProposal } from '@utt/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { sectionKey, type SectionMember } from '@/lib/sections';

/** Tab Nhóm: ai cũng xem nhóm; giảng viên và lớp trưởng đề xuất chia ngẫu nhiên rồi lưu. */
export function GroupsTab({
  sectionId,
  canManage,
  members,
}: {
  sectionId: string;
  canManage: boolean;
  members: SectionMember[];
}) {
  const groups = useQuery({
    queryKey: [...sectionKey(sectionId), 'groups'],
    queryFn: () => apiFetch<{ items: GroupDto[] }>(`/sections/${sectionId}/groups`).then((r) => r.items),
  });
  const names = new Map(members.map((m) => [m.id, m.name]));
  const [proposal, setProposal] = useState<GroupProposal[] | null>(null);
  const [size, setSize] = useState('4');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e, fallback));
    } finally {
      setBusy(false);
    }
  }

  const propose = () =>
    run(async () => {
      const r = await apiFetch<{ items: GroupProposal[] }>(`/sections/${sectionId}/groups/random`, {
        method: 'POST',
        body: JSON.stringify({ size: Number(size) }),
      });
      setProposal(r.items);
    }, 'Không chia được nhóm.');

  const save = () =>
    run(async () => {
      await apiFetch(`/sections/${sectionId}/groups`, { method: 'POST', body: JSON.stringify({ groups: proposal }) });
      setProposal(null);
      await groups.refetch();
    }, 'Không lưu được nhóm.');

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Nhóm bài tập</h2>
      {canManage && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface p-4">
          <label className="flex flex-col gap-1">
            <span>Số người mỗi nhóm</span>
            <input
              type="number"
              min={1}
              max={100}
              inputMode="numeric"
              value={size}
              onChange={(e) => setSize(e.target.value)}
              className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base text-ink"
            />
          </label>
          <Button variant="outline" disabled={busy || !size} onClick={() => void propose()} className="lg:self-start">
            Chia ngẫu nhiên
          </Button>
          {proposal && (
            <div data-testid="group-proposal" className="flex flex-col gap-2">
              <p className="font-semibold text-ink">Đề xuất (chưa lưu):</p>
              {proposal.length === 0 && <p className="text-muted">Mọi sinh viên đã có nhóm.</p>}
              {proposal.map((g) => (
                <p key={g.name}>
                  <span className="font-semibold text-brand">{g.name}: </span>
                  {g.userIds.map((id) => names.get(id) ?? '...').join(', ')}
                </p>
              ))}
              {proposal.length > 0 && (
                <Button busy={busy} onClick={() => void save()} className="lg:self-start">
                  Lưu các nhóm
                </Button>
              )}
            </div>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      )}
      <LoadState q={groups} label="Đang tải nhóm…" message="Không tải được danh sách nhóm.">
        <RowSkeleton rows={3} />
      </LoadState>
      {groups.data?.length === 0 && (
        <EmptyState title="Lớp chưa chia nhóm." hint="Giảng viên hoặc lớp trưởng chia nhóm ở mục này." />
      )}
      <ul className="flex flex-col gap-3">
        {groups.data?.map((g) => (
          <Card as="li" key={g.id} data-testid="group-card" className="flex flex-col gap-1 p-4 break-words">
            <p className="text-lg font-bold text-brand">{g.name}</p>
            <p className="text-ink">{g.members.map((m) => m.name).join(', ')}</p>
            {g.conversationId && (
              <Link
                href={`/chat/${g.conversationId}`}
                className="flex min-h-11 items-center font-semibold text-brand underline"
              >
                Mở chat nhóm
              </Link>
            )}
          </Card>
        ))}
      </ul>
    </div>
  );
}
