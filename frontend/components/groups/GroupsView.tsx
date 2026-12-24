'use client';

import type { SocialGroupDto } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadState } from '@/components/ui/LoadState';
import { MoreButton } from '@/components/ui/MoreButton';
import { SearchField } from '@/components/ui/SearchField';
import { Tabs } from '@/components/ui/Tabs';
import { useDebounced } from '@/lib/debounce';
import { useDiscoverGroups, useMyGroups } from '@/lib/groups';
import { GroupList, GroupListSkeleton } from './GroupCard';
import { GroupFormDialog } from './GroupFormDialog';

type Tab = 'discover' | 'mine';

/** Trang Hội nhóm: tìm nhóm để vào, và các nhóm của mình. */
export function GroupsView() {
  const router = useRouter();
  const tab: Tab = useSearchParams().get('tab') === 'mine' ? 'mine' : 'discover';
  const [creating, setCreating] = useState(false);
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Hội nhóm</h1>
        <Button onClick={() => setCreating(true)}>
          <Plus size={20} aria-hidden />
          Tạo nhóm
        </Button>
      </header>
      <Card className="overflow-hidden">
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
      <SearchField label="Tìm hội nhóm" placeholder="Tìm nhóm theo tên" value={q} onChange={setQ} />
      {!groups.isFetchNextPageError && (
        <LoadState q={groups} label="Đang tải danh sách nhóm…" message="Không tải được danh sách nhóm.">
          <GroupListSkeleton />
        </LoadState>
      )}
      {groups.data &&
        items.length === 0 &&
        (term ? (
          <EmptyState title={`Không có nhóm nào tên “${term}”.`} hint="Thử gõ ngắn hơn hoặc tìm bằng từ khác." />
        ) : (
          <EmptyState title="Chưa có nhóm nào." hint="Bạn lập nhóm đầu tiên nhé." />
        ))}
      <GroupList items={items} label="Nhóm để khám phá" />
      <MoreButton q={groups} message="Không tải thêm được nhóm." />
    </>
  );
}

function MyGroups() {
  const mine = useMyGroups();
  const by = (status: SocialGroupDto['myStatus']) => mine.data?.items.filter((g) => g.myStatus === status) ?? [];
  const sections = [
    { title: 'Lời mời', items: by('INVITED') },
    { title: 'Nhóm đã vào', items: by('ACTIVE') },
    { title: 'Đang chờ duyệt', items: by('REQUESTED') },
  ].filter((s) => s.items.length > 0);
  return (
    <>
      <LoadState q={mine} label="Đang tải nhóm của bạn…" message="Không tải được nhóm của bạn.">
        <GroupListSkeleton />
      </LoadState>
      {mine.data && sections.length === 0 && (
        <EmptyState title="Bạn chưa vào nhóm nào." hint="Xem thẻ Khám phá hoặc tự lập một nhóm." />
      )}
      {sections.map((s) => (
        <section key={s.title} className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-ink">{s.title}</h2>
          <GroupList items={s.items} label={s.title} />
        </section>
      ))}
    </>
  );
}
