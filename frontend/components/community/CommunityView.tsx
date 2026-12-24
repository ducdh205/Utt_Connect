'use client';

import { useQueryClient } from '@tanstack/react-query';
import { COMMUNITY_KIND_LABELS, COMMUNITY_KINDS, COMMUNITY_RULES, type CommunityKind } from '@utt/shared';
import { ArrowLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { SlideIn } from '@/components/ui/SlideIn';
import { Tabs } from '@/components/ui/Tabs';
import { communityKeys, filterUrl, isFiltering, listPath, noFilter, readFilter } from '@/lib/community';
import { CommunityFilters } from './CommunityFilters';
import { CommunityForm } from './CommunityForm';
import { CommunityList } from './CommunityList';

/** Các danh sách gom bài của cả sáu mục, kể cả bài đã xong. */
const VIEWS = {
  saved: { title: 'Đã lưu', empty: 'Bạn chưa lưu bài nào.', hint: 'Mở một bài rồi bấm Lưu để xem lại ở đây.' },
  mine: { title: 'Bài của tôi', empty: 'Bạn chưa đăng bài nào.', hint: undefined },
};

export function CommunityView() {
  const view = useSearchParams().get('view');
  return view === 'saved' || view === 'mine' ? <Collected key={view} view={view} /> : <Browse />;
}

function Collected({ view }: { view: keyof typeof VIEWS }) {
  const { title, empty, hint } = VIEWS[view];
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col">
        <Link href="/community" className="flex min-h-11 items-center gap-1.5 self-start font-semibold text-brand">
          <ArrowLeft size={20} aria-hidden />
          Về Cộng đồng
        </Link>
        <h1 className="text-2xl font-bold text-brand">{title}</h1>
      </div>
      <CommunityList
        path={`/community/posts/${view}?limit=20`}
        showKind
        empty={<EmptyState title={empty} hint={hint} />}
      />
    </section>
  );
}

/** Điện thoại: khung lọc đang mở. Nhớ qua lúc xem một bài, không thì về lại danh sách bị lệch chỗ. */
let filtersWereOpen = false;

function Browse() {
  const qc = useQueryClient();
  const filter = readFilter(useSearchParams());
  const { kind } = filter;
  const label = COMMUNITY_KIND_LABELS[kind];
  /** Mục đang soạn bài. Mục đang xem đổi (nút quay lại) thì đóng form, bài soạn dở vẫn được nhớ. */
  const [composing, setComposing] = useState<CommunityKind | null>(null);
  if (composing && composing !== kind) setComposing(null);
  const [filtersOpen, setFiltersOpen] = useState(filtersWereOpen);
  const openFilters = (open: boolean) => setFiltersOpen((filtersWereOpen = open));
  const filtering = isFiltering(filter);

  const clear = (k: CommunityKind) => window.history.replaceState(null, '', filterUrl(noFilter(k)));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h1 className="text-2xl font-bold text-brand">Cộng đồng</h1>
        <div className="flex items-center">
          {(['saved', 'mine'] as const).map((v) => (
            <Link
              key={v}
              href={`/community?view=${v}`}
              className="flex min-h-11 items-center rounded-lg px-2 font-semibold text-brand hover:bg-hover lg:px-3"
            >
              {VIEWS[v].title}
            </Link>
          ))}
          <Button aria-label={`Đăng bài: ${label}`} onClick={() => setComposing(kind)} className="ml-2 hidden lg:grid">
            <Plus size={20} aria-hidden />
            Đăng bài
          </Button>
        </div>
      </div>
      <div className="-mx-4">
        <Tabs
          label="Chuyên mục cộng đồng"
          idPrefix="tab"
          panelId="community-panel"
          value={kind}
          onChange={(k) => window.history.pushState(null, '', filterUrl(noFilter(k)))}
          items={COMMUNITY_KINDS.map((k) => ({ value: k, label: COMMUNITY_KIND_LABELS[k] }))}
        />
      </div>
      <SlideIn id={kind} index={COMMUNITY_KINDS.indexOf(kind)}>
        <div id="community-panel" role="tabpanel" aria-labelledby={`tab-${kind}`} className="flex flex-col gap-3">
          <CommunityFilters
            filter={filter}
            open={filtersOpen}
            onOpen={openFilters}
            onChange={(f) => window.history.replaceState(null, '', filterUrl(f))}
          />
          <CommunityList
            path={listPath(filter)}
            empty={
              filtering ? (
                <EmptyState
                  title="Không có bài nào khớp."
                  hint={
                    COMMUNITY_RULES[kind].course && filter.q
                      ? 'Muốn tìm theo môn học thì chọn môn trong bộ lọc.'
                      : 'Thử gõ ngắn hơn hoặc lọc rộng hơn.'
                  }
                  action={
                    // Khung lọc đang hiện thì đã có nút này rồi.
                    !filtersOpen && (
                      <Button variant="outline" onClick={() => clear(kind)} className="lg:hidden">
                        Xóa bộ lọc
                      </Button>
                    )
                  }
                />
              ) : (
                <EmptyState
                  title={`Chưa có bài nào trong mục ${label}.`}
                  action={<Button onClick={() => setComposing(kind)}>Đăng bài đầu tiên</Button>}
                />
              )
            }
          />
        </div>
      </SlideIn>
      <button
        type="button"
        aria-label={`Đăng bài: ${label}`}
        onClick={() => setComposing(kind)}
        className="fixed right-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-10 flex size-[56px] items-center justify-center rounded-full bg-accent text-on-accent shadow-float lg:hidden"
      >
        <Plus size={28} aria-hidden />
      </button>
      {composing && (
        <CommunityForm
          kind={composing}
          onClose={() => setComposing(null)}
          onSaved={() => {
            setComposing(null);
            clear(composing);
            void qc.resetQueries({ queryKey: communityKeys.all });
          }}
        />
      )}
    </section>
  );
}
