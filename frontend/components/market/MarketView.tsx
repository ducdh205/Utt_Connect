'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { LISTING_CATEGORIES, type ListingDto, type Page } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadError } from '@/components/ui/LoadError';
import { Loading } from '@/components/ui/Loading';
import { LoadState } from '@/components/ui/LoadState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useSections } from '@/lib/sections';
import { ListingCard } from './ListingCard';
import { ListingComposer } from './ListingComposer';

const GRID = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4';

const ListingSkeletons = () => (
  <div aria-hidden className={`sheen ${GRID}`}>
    {Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="flex flex-col gap-2">
        <Skeleton className="aspect-square rounded-2xl" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-3.5 w-4/5" />
      </div>
    ))}
  </div>
);

export function MarketView() {
  const qc = useQueryClient();
  const [category, setCategory] = useState('');
  const [courseId, setCourseId] = useState('');
  const [mine, setMine] = useState(false);
  const [composing, setComposing] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const sections = useSections();
  const courses = Array.from(new Map((sections.data ?? []).map((s) => [s.course.id, s.course])).values());

  const suggest = useQuery({
    queryKey: ['market', 'suggest'],
    queryFn: () => apiFetch<{ items: ListingDto[] }>('/market/suggestions'),
  });

  const q = useInfiniteQuery({
    queryKey: ['market', 'list', category, courseId, mine],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: '20' });
      if (category) p.set('category', category);
      if (courseId) p.set('courseId', courseId);
      if (mine) p.set('mine', 'true');
      if (pageParam) p.set('cursor', pageParam);
      return apiFetch<Page<ListingDto>>(`/market/listings?${p}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  useEffect(() => {
    const el = sentinel.current;
    // Vừa lỗi thì chờ người dùng bấm "Thử lại", không tự gọi lại liên tục.
    if (!el || !hasNextPage || isFetchNextPageError) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, items.length]);

  const filtering = !!category || !!courseId || mine;
  function clearFilters() {
    setCategory('');
    setCourseId('');
    setMine(false);
  }
  const suggested = suggest.data?.items ?? [];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Chợ sinh viên</h1>
        <Button onClick={() => setComposing(true)} className="hidden lg:grid">
          <Plus size={20} aria-hidden />
          Tạo tin bán
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-surface p-3">
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
          <span className="text-sm font-bold">Loại hàng</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base"
          >
            <option value="">Tất cả</option>
            {LISTING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
          <span className="text-sm font-bold">Môn học</span>
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base"
          >
            <option value="">Tất cả</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 px-1">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => setMine(e.target.checked)}
            className="h-5 w-5 accent-brand"
          />
          <span>Chỉ tin của tôi</span>
        </label>
      </div>

      {!filtering && suggested.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-brand">Gợi ý cho bạn</h2>
          <ul data-testid="suggestions" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {suggested.slice(0, 5).map((l) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </ul>
        </div>
      )}

      <h2 className="text-lg font-bold text-brand">{mine ? 'Tin của tôi' : 'Tin mới nhất'}</h2>
      {!isFetchNextPageError && (
        <LoadState q={q} label="Đang tải tin bán…" message="Không tải được tin bán.">
          <ListingSkeletons />
        </LoadState>
      )}
      {q.data &&
        items.length === 0 &&
        (filtering ? (
          <EmptyState
            title="Không có món nào khớp bộ lọc"
            hint="Thử chọn loại hàng hoặc môn khác, hoặc bỏ lọc để xem mọi tin."
            action={
              <Button variant="outline" onClick={clearFilters}>
                Bỏ lọc
              </Button>
            }
          />
        ) : (
          <EmptyState title="Chưa có tin bán nào." hint="Giáo trình cũ, đồ dùng không còn cần: đăng lên cho bạn khác." />
        ))}
      <ul data-testid="listings" className={GRID}>
        {items.map((l) => (
          <ListingCard key={l.id} listing={l} />
        ))}
      </ul>
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && !isFetchNextPageError && (
        <Loading label="Đang tải thêm tin bán…">
          <ListingSkeletons />
        </Loading>
      )}
      {isFetchNextPageError && (
        <LoadError
          compact
          message="Không tải thêm được tin bán."
          onRetry={() => void fetchNextPage()}
          retrying={isFetchingNextPage}
        />
      )}

      <button
        type="button"
        aria-label="Đăng tin bán"
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-10 flex size-[56px] items-center justify-center rounded-full bg-accent text-on-accent shadow-float lg:hidden"
      >
        <Plus size={28} aria-hidden />
      </button>
      <ListingComposer
        open={composing}
        courses={courses}
        onClose={() => setComposing(false)}
        onCreated={() => {
          void qc.resetQueries({ queryKey: ['market'] });
        }}
      />
    </section>
  );
}
