'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import type { CourseBriefDto } from '@utt/shared';
import { AssistantPanel } from '@/components/ai/AssistantPanel';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { ExperiencePanel } from '@/components/learning/ExperiencePanel';
import { QaPanel } from '@/components/learning/QaPanel';
import { Card } from '@/components/ui/Card';
import { loadFailed, LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { SlideIn } from '@/components/ui/SlideIn';
import { Tabs } from '@/components/ui/Tabs';
import { apiFetch } from '@/lib/api';

const TABS = [
  { value: 'documents', label: 'Tài liệu' },
  { value: 'qa', label: 'Hỏi đáp' },
  { value: 'experience', label: 'Kinh nghiệm' },
  { value: 'assistant', label: 'Trợ lý' },
] as const;
type Tab = (typeof TABS)[number]['value'];

const HeadSkeleton = () => (
  <Card className="p-4">
    <TextSkeleton lines={2} />
  </Card>
);

function CourseView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const tab: Tab = TABS.find((t) => t.value === search.get('tab'))?.value ?? 'documents';
  const openQuestionId = search.get('q') ?? undefined;
  const q = useQuery({ queryKey: ['course', id], queryFn: () => apiFetch<CourseBriefDto>(`/courses/${id}`) });
  const course = q.data;

  return (
    <section className="flex flex-col gap-4">
      <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
        Về danh sách lớp
      </Link>
      <LoadState q={q} label="Đang tải môn học…" message="Không tải được thông tin môn học.">
        <HeadSkeleton />
      </LoadState>
      {course && (
        <Card className="p-4">
          <p className="text-sm text-muted" data-testid="course-code">
            {course.code}
          </p>
          <h1 className="text-2xl font-bold break-words text-brand">{course.name}</h1>
        </Card>
      )}
      {/* Môn không xem được thì các mục bên trong cũng vậy, mở ra chỉ lặp lại cùng một lỗi. */}
      {!loadFailed(q) && (
        <>
          <Card className="more-right overflow-hidden pl-3 lg:pr-3">
            <Tabs
              label="Nội dung môn học"
              idPrefix="tab"
              panelId="tabpanel"
              items={[...TABS]}
              value={tab}
              onChange={(t) => window.history.replaceState(null, '', `/courses/${id}?tab=${t}`)}
            />
          </Card>
          <SlideIn id={tab} index={TABS.findIndex((t) => t.value === tab)}>
            <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
              {tab === 'documents' ? (
                <DocumentsPanel courseId={id} />
              ) : tab === 'qa' ? (
                <QaPanel key={openQuestionId} courseId={id} openQuestionId={openQuestionId} />
              ) : tab === 'experience' ? (
                <ExperiencePanel courseId={id} />
              ) : (
                <AssistantPanel courseId={id} />
              )}
            </div>
          </SlideIn>
        </>
      )}
    </section>
  );
}

export default function CoursePage() {
  return (
    <Suspense fallback={<HeadSkeleton />}>
      <CourseView />
    </Suspense>
  );
}
