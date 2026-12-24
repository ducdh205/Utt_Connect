import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { ViewTransition } from 'react';
import { classLook } from '@/lib/class-look';
import type { SectionBrief } from '@/lib/sections';
import { petalPath } from '@/lib/shapes';

const COVER = {
  1: ['bg-cov1', 'fill-cov1-2'],
  2: ['bg-cov2', 'fill-cov2-2'],
  3: ['bg-cov3', 'fill-cov3-2'],
};
const SHAPE = { rang: petalPath(10, 0.05), hoa: petalPath(6, 0.075), vuong: petalPath(4, 0.06) };

/** Bìa màu của lớp, ở thẻ lớp và ở đầu trang lớp. Đi từ thẻ sang trang (và ngược lại) thì bìa nở ra, thu về. */
export function ClassCover({ section, size }: { section: SectionBrief; size: 'card' | 'page' }) {
  const { course, code, lecturer } = section;
  const look = classLook(course.code, code);
  const [bg, fill] = COVER[look.cover];
  const page = size === 'page';
  const about = (
    <p className={page ? 'font-semibold' : 'text-sm font-semibold'}>
      {course.code} · Lớp {code}
    </p>
  );
  return (
    <ViewTransition name={`lop-${section.id}`} share="morph" default="none">
      <div
        className={`relative overflow-hidden text-white ${bg} ${page ? 'min-h-44 lg:rounded-t-2xl px-4 pt-1.5 pb-3 lg:min-h-52 lg:px-7 lg:pt-3.5' : 'min-h-26 rounded-t-2xl p-4 lg:min-h-32'}`}
      >
        <svg
          viewBox="0 0 240 150"
          preserveAspectRatio="xMaxYMid slice"
          aria-hidden
          className={`absolute inset-y-0 right-0 h-full ${page ? 'w-[46%]' : 'w-[62%]'}`}
        >
          <path transform="translate(92 -34) scale(2.2)" d={SHAPE[look.shape]} className={fill} />
        </svg>
        <div className="relative">
          {page ? (
            <>
              <Link href="/classes" className="inline-flex min-h-11 items-center gap-1.5 font-semibold">
                <ArrowLeft size={20} aria-hidden />
                Về danh sách lớp
              </Link>
              {about}
              <h1 className="mt-1 text-[1.7rem] leading-tight font-extrabold tracking-tight text-balance break-words lg:text-[2.4rem]">
                {course.name}
              </h1>
              <p className="mt-1.5">Giảng viên: {lecturer.name}</p>
              <Link
                href={`/courses/${course.id}`}
                data-testid="course-link"
                className="inline-flex min-h-11 items-center font-semibold underline"
              >
                Trang môn học
              </Link>
            </>
          ) : (
            <>
              {about}
              <h2 className="mt-1 max-w-[88%] text-xl leading-tight font-bold text-balance break-words">
                {course.name}
              </h2>
            </>
          )}
        </div>
      </div>
    </ViewTransition>
  );
}
