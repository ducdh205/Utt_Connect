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
import { loadFailed, LoadState } from '@/components/ui/LoadState';
import { apiFetch } from '@/lib/api';

const TABS = [
  { key: 'documents', label: 'Tài liệu' },
  { key: 'qa', label: 'Hỏi đáp' },
  { key: 'experience', label: 'Kinh nghiệm' },
  { key: 'assistant', label: 'Trợ lý' },
] as const;
type TabKey = (typeof TABS)[number]['key'];
const isTab = (v: string | null): v is TabKey => TABS.some((t) => t.key === v);

function CourseView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const tab: TabKey = isTab(search.get('tab')) ? (search.get('tab') as TabKey) : 'documents';
  const q = useQuery({ queryKey: ['course', id], queryFn: () => apiFetch<CourseBriefDto>(`/courses/${id}`) });
  const course = q.data;

  return (
    <section className="flex flex-col gap-4">
      <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
        Về danh sách lớp
      </Link>
      <LoadState q={q} label="Đang tải môn học…" message="Không tải được thông tin môn học." />
      {course && (
        <header className="rounded-2xl bg-surface p-4">
          <p className="text-sm text-muted" data-testid="course-code">
            {course.code}
          </p>
          <h1 className="text-2xl font-bold text-brand">{course.name}</h1>
        </header>
      )}
      {/* Môn không xem được thì các mục bên trong cũng vậy, mở ra chỉ lặp lại cùng một lỗi. */}
      {!loadFailed(q) && (
        <>
          <div role="tablist" aria-label="Nội dung môn học" className="flex gap-1 overflow-x-auto border-b border-line">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="tabpanel"
                onClick={() => window.history.replaceState(null, '', `/courses/${id}?tab=${t.key}`)}
                className={`min-h-11 shrink-0 border-b-4 px-3 font-semibold ${tab === t.key ? 'border-accent text-brand' : 'border-transparent text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} className="flex flex-col gap-4">
            {tab === 'documents' ? (
              <DocumentsPanel courseId={id} />
            ) : tab === 'qa' ? (
              <QaPanel courseId={id} openQuestionId={search.get('q') ?? undefined} />
            ) : tab === 'experience' ? (
              <ExperiencePanel courseId={id} />
            ) : (
              <AssistantPanel courseId={id} />
            )}
          </div>
        </>
      )}
    </section>
  );
}

export default function CoursePage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <CourseView />
    </Suspense>
  );
}
