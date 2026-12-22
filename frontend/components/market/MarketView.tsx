'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { LISTING_CATEGORIES, type ListingDto, type Page } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch } from '@/lib/api';
import { ListingCard } from './ListingCard';
import { ListingComposer, type CourseOption } from './ListingComposer';

interface SectionItem {
  course: CourseOption;
}

export function MarketView() {
  const qc = useQueryClient();
  const [category, setCategory] = useState('');
  const [courseId, setCourseId] = useState('');
  const [mine, setMine] = useState(false);
  const [composing, setComposing] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const sections = useQuery({ queryKey: ['sections'], queryFn: () => apiFetch<{ items: SectionItem[] }>('/sections') });
  const courses = Array.from(new Map((sections.data?.items ?? []).map((s) => [s.course.id, s.course])).values());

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
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && !isFetchingNextPage && void fetchNextPage(),
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  const filtering = !!category || !!courseId || mine;
  const suggested = suggest.data?.items ?? [];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Chợ sinh viên</h1>
        <button
          type="button"
          onClick={() => setComposing(true)}
          className="hidden min-h-10 items-center gap-2 rounded-md bg-accent px-4 font-bold text-on-accent lg:flex"
        >
          <Plus size={20} aria-hidden />
          Tạo tin bán
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-lg bg-surface p-3 shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
          <span className="text-sm font-bold">Loại hàng</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-base"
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
            className="min-h-11 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-base"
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
      {q.isPending && <p className="text-muted">Đang tải...</p>}
      {q.isError && <ErrorNote>Không tải được danh sách tin. Hãy thử lại sau.</ErrorNote>}
      {q.isSuccess && items.length === 0 && <p className="text-muted">Chưa có tin bán nào.</p>}
      <ul data-testid="listings" className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((l) => (
          <ListingCard key={l.id} listing={l} />
        ))}
      </ul>
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <p className="text-center text-muted">Đang tải thêm...</p>}

      <button
        type="button"
        aria-label="Đăng tin bán"
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg lg:hidden"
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
