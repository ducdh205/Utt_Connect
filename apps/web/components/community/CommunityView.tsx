'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CLASSIFIED_KIND_LABELS,
  STUDY_KIND_LABELS,
  type ClassifiedDto,
  type ClassifiedKind,
  type ConversationDto,
  type Page,
  type StudyKind,
  type StudyPostDto,
} from '@utt/shared';
import { MessageCircle, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { formatRelative } from '@/lib/time';
import { PostComposer, type ComposerKind, type CourseOption } from './PostComposer';

type Tab = { id: string; label: string } & ComposerKind;

const TABS: Tab[] = [
  { id: 'study-buddy', label: STUDY_KIND_LABELS.STUDY_BUDDY, type: 'study', kind: 'STUDY_BUDDY' },
  { id: 'tutor', label: STUDY_KIND_LABELS.TUTOR, type: 'study', kind: 'TUTOR' },
  { id: 'room', label: CLASSIFIED_KIND_LABELS.ROOM, type: 'classified', kind: 'ROOM' },
  { id: 'roommate', label: CLASSIFIED_KIND_LABELS.ROOMMATE, type: 'classified', kind: 'ROOMMATE' },
  { id: 'lost-found', label: CLASSIFIED_KIND_LABELS.LOST_FOUND, type: 'classified', kind: 'LOST_FOUND' },
  { id: 'job', label: CLASSIFIED_KIND_LABELS.JOB, type: 'classified', kind: 'JOB' },
];

interface SectionItem {
  course: CourseOption;
}

type Item = StudyPostDto | ClassifiedDto;

export function CommunityView() {
  const qc = useQueryClient();
  const [active, setActive] = useState(0);
  const [composing, setComposing] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = TABS[active];

  const sections = useQuery({ queryKey: ['sections'], queryFn: () => apiFetch<{ items: SectionItem[] }>('/sections') });
  const courses = Array.from(new Map((sections.data?.items ?? []).map((s) => [s.course.id, s.course])).values());

  function onKey(e: React.KeyboardEvent, i: number) {
    const next = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Cộng đồng</h1>
      <div role="tablist" aria-label="Chuyên mục cộng đồng" className="-mx-4 flex gap-1 overflow-x-auto px-4">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls="community-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
            className={`min-h-11 shrink-0 border-b-4 px-3 font-medium whitespace-nowrap ${i === active ? 'border-accent font-bold text-brand' : 'border-transparent text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id="community-panel" role="tabpanel" aria-labelledby={`tab-${tab.id}`} className="flex flex-col gap-3">
        <TabList key={tab.id} tab={tab} />
      </div>
      <button
        type="button"
        aria-label={`Đăng bài: ${tab.label}`}
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-brand shadow-lg lg:bottom-8"
      >
        <Plus size={28} aria-hidden />
      </button>
      <PostComposer
        key={tab.id}
        open={composing}
        target={tab}
        courses={courses}
        onClose={() => setComposing(false)}
        onCreated={() => void qc.resetQueries({ queryKey: ['community', tab.id] })}
      />
    </section>
  );
}

function TabList({ tab }: { tab: Tab }) {
  const qc = useQueryClient();
  const router = useRouter();
  const sentinel = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const base = tab.type === 'study' ? '/community/study-posts' : '/community/classifieds';

  const q = useInfiniteQuery({
    queryKey: ['community', tab.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ limit: '20', kind: tab.kind });
      if (pageParam) p.set('cursor', pageParam);
      return apiFetch<Page<Item>>(`${base}?${p}`);
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && !isFetchingNextPage && void fetchNextPage(), { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, items.length]);

  async function contact(id: string) {
    setNotice(null);
    try {
      const conv = await apiFetch<ConversationDto>(`${base}/${id}/contact`, { method: 'POST' });
      router.push(`/chat/${conv.id}`);
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Không mở được cuộc trò chuyện.');
    }
  }

  async function remove(id: string) {
    dialogRef.current?.close();
    setConfirmId(null);
    setNotice(null);
    try {
      await apiFetch(`${base}/${id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['community', tab.id] });
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Không xóa được bài.');
    }
  }

  return (
    <>
      {notice && <ErrorNote>{notice}</ErrorNote>}
      {q.isPending && <p className="text-muted">Đang tải...</p>}
      {q.isError && <ErrorNote>Không tải được danh sách. Hãy thử lại sau.</ErrorNote>}
      {q.isSuccess && items.length === 0 && <p className="text-muted">Chưa có bài nào trong mục {tab.label}.</p>}
      <ul data-testid="community-items" className="flex flex-col gap-2">
        {items.map((it) => (
          <li key={it.id} data-testid="community-item" className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                {'title' in it && <p className="font-bold break-words text-ink">{it.title}</p>}
                <p className="text-sm text-muted">
                  <Link href={`/u/${it.author.id}`} className="font-medium text-brand underline">
                    {it.author.name}
                  </Link>
                  {' · '}
                  {formatRelative(it.createdAt)}
                  {'course' in it && it.course ? ` · ${it.course.code}` : ''}
                </p>
              </div>
              {!it.mine && (
                <SafetyMenu
                  className="-mt-2 -mr-2 shrink-0"
                  targetType={tab.type === 'study' ? 'STUDY_POST' : 'CLASSIFIED'}
                  targetId={it.id}
                  noun="bài đăng"
                  block={{ userId: it.author.id, name: it.author.name }}
                  onBlocked={() => void qc.invalidateQueries({ queryKey: ['community', tab.id] })}
                />
              )}
            </div>
            <p className="break-words whitespace-pre-wrap">{it.body}</p>
            <div className="flex justify-end">
              {it.mine ? (
                <button type="button" onClick={() => { setConfirmId(it.id); dialogRef.current?.showModal(); }} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 font-medium">
                  <Trash2 size={20} aria-hidden className="text-brand" />
                  Xóa
                </button>
              ) : (
                <button type="button" onClick={() => void contact(it.id)} className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-brand">
                  <MessageCircle size={20} aria-hidden />
                  Liên hệ
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialogRef}
        aria-label="Xác nhận xóa bài"
        onClose={() => setConfirmId(null)}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-surface p-4 text-ink backdrop:bg-ink/50"
      >
        <div className="flex flex-col gap-3">
          <p className="text-lg font-bold text-ink">Xóa bài đăng này?</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => dialogRef.current?.close()} className="min-h-11 flex-1 rounded-lg border border-line px-4 font-medium">
              Hủy
            </button>
            <button type="button" onClick={() => confirmId && void remove(confirmId)} className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-bold text-brand">
              Xóa
            </button>
          </div>
        </div>
      </dialog>
      <div ref={sentinel} aria-hidden className="h-1" />
      {isFetchingNextPage && <p className="text-center text-muted">Đang tải thêm...</p>}
    </>
  );
}
