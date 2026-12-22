'use client';

import { useCallback, useEffect, useState } from 'react';
import { type BlockedUserDto } from '@utt/shared';
import { apiFetch, errorMessage } from '@/lib/api';

export function BlockedList() {
  const [items, setItems] = useState<BlockedUserDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    apiFetch<{ items: BlockedUserDto[] }>('/blocks')
      .then((r) => setItems(r.items))
      .catch((e: unknown) => setError(errorMessage(e, 'Không tải được danh sách chặn.')));
  }, []);
  useEffect(load, [load]);

  async function unblock(u: BlockedUserDto) {
    setError(null);
    try {
      await apiFetch(`/blocks/${u.userId}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setError(errorMessage(e, 'Không bỏ chặn được.'));
    }
  }

  return (
    <section
      aria-labelledby="blocked-h"
      className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
    >
      <h2 id="blocked-h" className="text-lg font-bold text-brand">
        Người đã chặn
      </h2>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p className="text-muted">Bạn chưa chặn ai.</p>}
      <ul className="flex flex-col">
        {items?.map((u) => (
          <li
            key={u.userId}
            data-testid="blocked-user"
            className="flex items-center justify-between gap-2 border-t border-line first:border-t-0"
          >
            <span className="min-w-0 truncate">{u.name}</span>
            <button
              type="button"
              onClick={() => void unblock(u)}
              className="min-h-11 shrink-0 px-3 font-bold text-brand underline"
            >
              Bỏ chặn
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
