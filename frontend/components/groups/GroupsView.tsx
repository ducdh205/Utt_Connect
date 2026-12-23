'use client';

import type { SocialGroupDto } from '@utt/shared';
import { Plus, Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/debounce';
import { useDiscoverGroups, useMyGroups } from '@/lib/groups';
import { GroupList } from './GroupCard';
import { GroupFormDialog } from './GroupFormDialog';
import { MoreButton } from './MoreButton';

type Tab = 'discover' | 'mine';

/** Trang Hội nhóm: tìm nhóm để vào, và các nhóm của mình. */
export function GroupsView() {
  const router = useRouter();
  const tab: Tab = useSearchParams().get('tab') === 'mine' ? 'mine' : 'discover';
  const [creating, setCreating] = useState(false);
  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Hội nhóm</h1>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent"
        >
          <Plus size={20} aria-hidden />
          Tạo nhóm
        </button>
      </header>
      <Card>
        <Tabs<Tab>
          label="Danh sách hội nhóm"
          value={tab}
          onChange={(t) => window.history.replaceState(null, '', t === 'mine' ? '/groups?tab=mine' : '/groups')}
          items={[
            { value: 'discover', label: 'Khám phá' },
            { value: 'mine', label: 'Nhóm của tôi' },
          ]}
        />
      </Card>
      {tab === 'mine' ? <MyGroups /> : <Discover />}
      {creating && (
        <GroupFormDialog onClose={() => setCreating(false)} onSaved={(g) => router.push(`/groups/${g.id}`)} />
      )}
    </section>
  );
}

function Discover() {
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const groups = useDiscoverGroups(term);
  const items = groups.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <label className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 focus-within:ring-2 focus-within:ring-info">
        <Search size={18} aria-hidden className="text-muted" />
        <input
          type="search"
          aria-label="Tìm hội nhóm"
          placeholder="Tìm nhóm theo tên"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-ink focus:outline-none"
        />
      </label>
      {groups.isPending && <RowSkeleton rows={4} />}
      {groups.isError && <ErrorNote>{errorMessage(groups.error, 'Không tải được danh sách nhóm.')}</ErrorNote>}
      {groups.isSuccess && items.length === 0 && (
        <p className="text-muted">
          {term ? `Không có nhóm nào tên “${term}”.` : 'Chưa có nhóm nào. Bạn lập nhóm đầu tiên nhé.'}
        </p>
      )}
      <GroupList items={items} label="Nhóm để khám phá" />
      <MoreButton query={groups} />
    </>
  );
}

function MyGroups() {
  const mine = useMyGroups();
  if (mine.isPending) return <RowSkeleton rows={4} />;
  if (mine.isError) return <ErrorNote>{errorMessage(mine.error, 'Không tải được nhóm của bạn.')}</ErrorNote>;
  const by = (status: SocialGroupDto['myStatus']) => mine.data.items.filter((g) => g.myStatus === status);
  const sections = [
    { title: 'Lời mời', items: by('INVITED') },
    { title: 'Nhóm đã vào', items: by('ACTIVE') },
    { title: 'Đang chờ duyệt', items: by('REQUESTED') },
  ].filter((s) => s.items.length > 0);
  if (sections.length === 0)
    return <p className="text-muted">Bạn chưa vào nhóm nào. Xem thẻ Khám phá hoặc tự lập một nhóm.</p>;
  return sections.map((s) => (
    <section key={s.title} className="flex flex-col gap-2">
      <h2 className="text-lg font-bold text-ink">{s.title}</h2>
      <GroupList items={s.items} label={s.title} />
    </section>
  ));
}
