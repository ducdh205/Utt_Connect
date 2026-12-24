'use client';

import Link from 'next/link';
import { Search, SquarePen } from 'lucide-react';
import { useState } from 'react';
import { toSearch } from '@utt/shared';
import { LoadState } from '@/components/ui/LoadState';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { useConversations } from '@/lib/chat';
import { ConversationRowBody } from './ConversationRow';

type Filter = 'all' | 'unread' | 'groups';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unread', label: 'Chưa đọc' },
  { value: 'groups', label: 'Nhóm lớp' },
];

export function ConversationList({ activeId }: { activeId?: string }) {
  const load = useConversations();
  const { data } = load;
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const needle = toSearch(q);
  const items = (data ?? []).filter(
    (c) =>
      (filter === 'all' || (filter === 'unread' ? c.unreadCount > 0 : c.type !== 'DIRECT')) &&
      (!needle || toSearch(c.title).includes(needle)),
  );
  return (
    <section aria-label="Danh sách hội thoại" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[1.625rem] font-extrabold tracking-tight text-ink">Đoạn chat</h1>
          <Link
            href="/people"
            aria-label="Tìm người để nhắn tin"
            title="Tìm người để nhắn tin"
            className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover"
          >
            <SquarePen size={22} aria-hidden />
          </Link>
        </div>
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-hover px-3.5 focus-within:ring-2 focus-within:ring-info">
          <Search size={18} aria-hidden className="text-muted" />
          <input
            type="search"
            aria-label="Tìm trong đoạn chat"
            placeholder="Tìm trong đoạn chat"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-ink focus:outline-none"
          />
        </label>
        <div role="group" aria-label="Lọc hội thoại" className="flex flex-wrap">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`min-h-11 rounded-full px-4 font-semibold ${filter === f.value ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-hover'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <LoadState q={load} label="Đang tải hội thoại…" message="Không tải được danh sách hội thoại.">
          <RowSkeleton />
        </LoadState>
        {data?.length === 0 && (
          <p className="p-2 text-muted">
            Bạn chưa có hội thoại nào.{' '}
            <Link href="/people" className="text-info underline">
              Tìm người để nhắn tin
            </Link>
            .
          </p>
        )}
        {data && data.length > 0 && items.length === 0 && <p className="p-2 text-muted">Không có hội thoại phù hợp.</p>}
        <ul className="flex flex-col">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={`/chat/${c.id}`}
                data-testid="conversation-item"
                aria-current={c.id === activeId ? 'page' : undefined}
                className={`flex min-h-[74px] items-center gap-3 rounded-xl px-2.5 py-2 ${c.id === activeId ? 'bg-brand-soft' : 'hover:bg-hover'}`}
              >
                <ConversationRowBody c={c} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
