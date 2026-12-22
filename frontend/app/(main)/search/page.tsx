'use client';

import { Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { TABS, type Tab, enc, SearchResults } from '@/components/search/SearchResults';

function useDebounced(value: string, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'all') as Tab;
  // Tìm lại khi gõ ở ô tìm kiếm trên thanh trên trong lúc đang ở trang này.
  useEffect(() => {
    const v = params.get('q');
    if (v !== null) setQ(v);
  }, [params]);
  const term = useDebounced(q.trim());

  const go = (next: { q?: string; tab?: Tab }) => {
    const nq = next.q ?? q.trim();
    const nt = next.tab ?? tab;
    router.replace(`/search?q=${enc(nq)}${nt === 'all' ? '' : `&tab=${nt}`}`, { scroll: false });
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
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
          <Search size={18} aria-hidden className="text-muted" />
          <input
            type="search"
            aria-label="Tìm người, bài viết, tin bán, tin nhắn"
            placeholder="Tìm người, bài viết, tin bán, tin nhắn…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            className="min-h-11 flex-1 bg-transparent text-base text-ink focus:outline-none"
          />
        </label>
      </form>
      <div role="tablist" aria-label="Loại kết quả" className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => go({ tab: t.id })}
            className={`min-h-9 shrink-0 rounded-full px-4 font-semibold ${tab === t.id ? 'bg-brand-soft text-brand' : 'bg-surface text-ink hover:bg-hover'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!term ? (
        <p className="text-muted">
          Gõ tên bạn bè, mã sinh viên, nội dung bài viết, món đồ cần mua hoặc câu trong tin nhắn. Không cần gõ dấu.
        </p>
      ) : (
        <SearchResults term={term} tab={tab} onMore={(t) => go({ tab: t })} />
      )}
    </section>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <SearchView />
    </Suspense>
  );
}
