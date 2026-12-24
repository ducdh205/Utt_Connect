'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ClassCard } from '@/components/classes/ClassCard';
import { RosterImport } from '@/components/classes/RosterImport';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadState } from '@/components/ui/LoadState';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useMe } from '@/lib/chat';
import { useDeadlines } from '@/lib/deadlines';
import { sectionsKey, useSections } from '@/lib/sections';

/** Bao nhiêu cột vừa chỗ thì xếp bấy nhiêu, chữ phóng to thì tự về một cột. */
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-3 lg:gap-5';

export default function ClassesPage() {
  const qc = useQueryClient();
  const sections = useSections();
  const deadlines = useDeadlines();
  const { data: me } = useMe();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Lớp học</h1>
      <LoadState q={sections} label="Đang tải danh sách lớp…" message="Không tải được danh sách lớp.">
        <div className={GRID}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </LoadState>
      {sections.data?.length === 0 && (
        <EmptyState
          title="Bạn chưa thuộc lớp học phần nào."
          hint="Lớp hiện ra khi giảng viên nhập danh sách có tên bạn."
        />
      )}
      {!!sections.data?.length && (
        <ul className={GRID}>
          {sections.data.map((s) => (
            <ClassCard key={s.id} section={s} deadlines={deadlines} />
          ))}
        </ul>
      )}
      {me?.role === 'LECTURER' && (
        <RosterImport onApplied={() => void qc.invalidateQueries({ queryKey: sectionsKey })} />
      )}
    </section>
  );
}
