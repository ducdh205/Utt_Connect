'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CLASSIFIED_KIND_LABELS, STUDY_KIND_LABELS } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { PostComposer, type CourseOption } from './PostComposer';
import { CommunityList, type Tab } from './CommunityList';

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

export function CommunityView() {
  const qc = useQueryClient();
  const [active, setActive] = useState(0);
  const [composing, setComposing] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = TABS[active];

  const sections = useQuery({ queryKey: ['sections'], queryFn: () => apiFetch<{ items: SectionItem[] }>('/sections') });
  const courses = Array.from(new Map((sections.data?.items ?? []).map((s) => [s.course.id, s.course])).values());

  function onKey(e: React.KeyboardEvent, i: number) {
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % TABS.length
        : e.key === 'ArrowLeft'
          ? (i + TABS.length - 1) % TABS.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TABS.length - 1
              : -1;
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
        <CommunityList key={tab.id} tab={tab} />
      </div>
      <button
        type="button"
        aria-label={`Đăng bài: ${tab.label}`}
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-float lg:bottom-8"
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
