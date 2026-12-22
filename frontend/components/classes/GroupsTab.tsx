'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { GroupDto, GroupProposal } from '@utt/shared';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';

/** Tab Nhóm: ai cũng xem nhóm; giảng viên và lớp trưởng đề xuất chia ngẫu nhiên rồi lưu. */
export function GroupsTab({
  sectionId,
  canManage,
  names,
}: {
  sectionId: string;
  canManage: boolean;
  names: Map<string, string>;
}) {
  const [groups, setGroups] = useState<GroupDto[] | null>(null);
  const [proposal, setProposal] = useState<GroupProposal[] | null>(null);
  const [size, setSize] = useState('4');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      apiFetch<{ items: GroupDto[] }>(`/sections/${sectionId}/groups`)
        .then((r) => setGroups(r.items))
        .catch((e: unknown) => setError(errorMessage(e, 'Không tải được danh sách nhóm.'))),
    [sectionId],
  );
  useEffect(() => {
    void load();
  }, [load]);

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
      await load();
    }, 'Không lưu được nhóm.');

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold text-brand">Nhóm bài tập</h2>
      {canManage && (
        <div className="flex flex-col gap-3 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3">
          <label className="flex flex-col gap-1">
            <span>Số người mỗi nhóm</span>
            <input
              type="number"
              min={1}
              max={100}
              inputMode="numeric"
              value={size}
              onChange={(e) => setSize(e.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink"
            />
          </label>
          <button
            type="button"
            disabled={busy || !size}
            onClick={() => void propose()}
            className="min-h-11 rounded-lg border border-brand bg-surface px-4 font-bold text-brand disabled:opacity-50"
          >
            Chia ngẫu nhiên
          </button>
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
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save()}
                  className="min-h-11 rounded-lg bg-accent px-4 font-bold text-on-accent disabled:opacity-50"
                >
                  Lưu các nhóm
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {groups === null && !error && <p className="text-muted">Đang tải...</p>}
      {groups?.length === 0 && <p className="text-muted">Lớp chưa chia nhóm.</p>}
      <ul className="flex flex-col gap-3">
        {groups?.map((g) => (
          <li
            key={g.id}
            data-testid="group-card"
            className="flex flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3"
          >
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
          </li>
        ))}
      </ul>
    </div>
  );
}
