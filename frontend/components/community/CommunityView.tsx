'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CLASSIFIED_KIND_LABELS, STUDY_KIND_LABELS } from '@utt/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SlideIn } from '@/components/ui/SlideIn';
import { Tabs } from '@/components/ui/Tabs';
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
  const tab = TABS[active];

  const sections = useQuery({ queryKey: ['sections'], queryFn: () => apiFetch<{ items: SectionItem[] }>('/sections') });
  const courses = Array.from(new Map((sections.data?.items ?? []).map((s) => [s.course.id, s.course])).values());

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-brand">Cộng đồng</h1>
        <Button aria-label={`Đăng bài: ${tab.label}`} onClick={() => setComposing(true)} className="hidden lg:grid">
          <Plus size={20} aria-hidden />
          Đăng bài
        </Button>
      </div>
      <div className="-mx-4">
        <Tabs
          label="Chuyên mục cộng đồng"
          idPrefix="tab"
          panelId="community-panel"
          value={tab.id}
          onChange={(id) => setActive(TABS.findIndex((t) => t.id === id))}
          items={TABS.map((t) => ({ value: t.id, label: t.label }))}
        />
      </div>
      <SlideIn id={tab.id} index={active}>
        <div id="community-panel" role="tabpanel" aria-labelledby={`tab-${tab.id}`} className="flex flex-col gap-3">
          <CommunityList tab={tab} />
        </div>
      </SlideIn>
      <button
        type="button"
        aria-label={`Đăng bài: ${tab.label}`}
        onClick={() => setComposing(true)}
        className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-float lg:hidden"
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
