'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { TABS, type Tab, enc, SearchResults } from '@/components/search/SearchResults';
import { Card } from '@/components/ui/Card';
import { SearchField } from '@/components/ui/SearchField';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs } from '@/components/ui/Tabs';
import { useDebounced } from '@/lib/debounce';

function SearchView() {
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const tab = (TABS.find((t) => t.value === params.get('tab'))?.value ?? 'all') as Tab;
  // Tìm lại khi gõ ở ô tìm kiếm ở menu trái trong lúc đang ở trang này.
  useEffect(() => {
    const v = params.get('q');
    if (v !== null) setQ(v);
  }, [params]);
  const term = useDebounced(q.trim());

  const go = (next: { q?: string; tab?: Tab }) => {
    const nq = next.q ?? q.trim();
    const nt = next.tab ?? tab;
    window.history.replaceState(null, '', `/search?q=${enc(nq)}${nt === 'all' ? '' : `&tab=${nt}`}`);
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Tìm kiếm</h1>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go({});
        }}
      >
        <SearchField
          label="Tìm người, bài viết, hội nhóm, tin bán, tin nhắn"
          placeholder="Tìm người, bài viết, hội nhóm, tin bán…"
          value={q}
          onChange={setQ}
          autoFocus
        />
      </form>
      <Card className="more-right overflow-hidden">
        <Tabs label="Loại kết quả" items={[...TABS]} value={tab} onChange={(t) => go({ tab: t })} />
      </Card>
      {!term ? (
        <p className="text-muted">
          Gõ tên bạn bè, mã sinh viên, nội dung bài viết, tên nhóm, món đồ cần mua hoặc câu trong tin nhắn. Không cần gõ
          dấu.
        </p>
      ) : (
        <SearchResults term={term} tab={tab} onMore={(t) => go({ tab: t })} />
      )}
    </section>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<Skeleton className="h-11 w-full rounded-full" />}>
      <SearchView />
    </Suspense>
  );
}
