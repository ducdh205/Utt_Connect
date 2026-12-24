import type { UseQueryResult } from '@tanstack/react-query';
import type { DeadlineDto } from '@utt/shared';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import type { SectionItem } from '@/lib/sections';
import { ClassCover } from './ClassCover';
import { NextDue } from './NextDue';

/** Thẻ lớp: bìa, giảng viên, sĩ số và hạn gần nhất. Cả thẻ là một link sang trang lớp. */
export function ClassCard({ section: s, deadlines }: { section: SectionItem; deadlines: UseQueryResult<DeadlineDto[]> }) {
  return (
    <Card
      as="li"
      className="flex transition-transform duration-(--t-pop) ease-out active:scale-[0.985] lg:hover:-translate-y-1 lg:hover:shadow-float"
    >
      <Link href={`/classes/${s.id}`} data-testid="section-card" className="flex min-w-0 flex-1 flex-col rounded-2xl">
        <ClassCover section={s} size="card" />
        <div className="flex flex-1 flex-col gap-2.5 px-4 pt-3 pb-3.5">
          <div className="text-sm text-muted">
            <p className="break-words">Giảng viên: {s.lecturer.name}</p>
            <p>
              {s.studentCount} sinh viên
              {s.isLeader && <span className="font-semibold text-brand"> · Bạn là lớp trưởng</span>}
            </p>
          </div>
          <div className="mt-auto flex min-h-18 items-center border-t border-line pt-3">
            <NextDue q={deadlines} sectionId={s.id} />
          </div>
        </div>
      </Link>
    </Card>
  );
}
