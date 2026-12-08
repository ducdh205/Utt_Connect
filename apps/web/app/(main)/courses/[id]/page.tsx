'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import type { CourseBriefDto } from '@utt/shared';
import { DocumentsPanel } from '@/components/documents/DocumentsPanel';
import { ExperiencePanel } from '@/components/learning/ExperiencePanel';
import { QaPanel } from '@/components/learning/QaPanel';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';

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
  const router = useRouter();
  const search = useSearchParams();
  const tab: TabKey = isTab(search.get('tab')) ? (search.get('tab') as TabKey) : 'documents';
  const [course, setCourse] = useState<CourseBriefDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<CourseBriefDto>(`/courses/${id}`)
      .then(setCourse)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Không tải được thông tin môn học.'));
  }, [id]);

  return (
    <section className="flex flex-col gap-4">
      <Link href="/classes" className="flex min-h-11 items-center font-semibold text-brand underline">
        Về danh sách lớp
      </Link>
      {error && <ErrorNote>{error}</ErrorNote>}
      {course && (
        <header className="rounded-lg border border-line bg-surface p-4">
          <p className="text-sm text-muted" data-testid="course-code">
            {course.code}
          </p>
          <h1 className="text-2xl font-bold text-brand">{course.name}</h1>
        </header>
      )}
      <div role="tablist" aria-label="Nội dung môn học" className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="tabpanel"
            onClick={() => router.replace(`/courses/${id}?tab=${t.key}`, { scroll: false })}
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
          <>
            <h2 className="text-lg font-bold text-brand">{TABS.find((t) => t.key === tab)?.label}</h2>
            <p className="text-muted">Sắp có</p>
          </>
        )}
      </div>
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
