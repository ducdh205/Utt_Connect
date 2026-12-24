'use client';

import { useQuery } from '@tanstack/react-query';
import type { CommunityPostDto } from '@utt/shared';
import { X } from 'lucide-react';
import { LoadState } from '@/components/ui/LoadState';
import { TextSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useDebounced } from '@/lib/debounce';
import { Field, FIELD } from './fields';

export type Course = NonNullable<CommunityPostDto['course']>;

/** Chọn một môn trong mọi môn của trường: gõ tên hoặc mã rồi bấm môn. `text` là chữ đang gõ, chưa phải môn đã chọn. */
export function CourseSelect({
  value,
  text,
  error,
  onChange,
  onText,
}: {
  value: Course | null;
  text: string;
  error?: string;
  onChange: (course: Course | null) => void;
  onText: (text: string) => void;
}) {
  const term = useDebounced(text.trim());
  const q = useQuery({
    queryKey: ['course-search', term],
    queryFn: () => apiFetch<{ items: Course[] }>(`/courses?q=${encodeURIComponent(term)}`),
    enabled: !!term && !value,
  });
  if (value)
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-bold">Môn học</span>
        <p className="flex items-center gap-2 rounded-lg bg-brand-soft pl-3">
          <span className="min-w-0 flex-1 break-words">
            {value.code} - {value.name}
          </span>
          {/* autoFocus ở nút này và ô tìm: chọn hay bỏ môn thì phần vừa bấm biến mất, tiêu điểm sang phần thay nó. */}
          <button
            type="button"
            autoFocus
            aria-label="Bỏ môn đã chọn"
            onClick={() => onChange(null)}
            className="flex size-[44px] shrink-0 items-center justify-center rounded-lg text-muted"
          >
            <X size={20} aria-hidden />
          </button>
        </p>
      </div>
    );
  return (
    <div className="flex flex-col gap-1">
      <Field label="Môn học (tùy chọn)" error={error}>
        {(aria) => (
          <input
            {...aria}
            autoFocus
            name="course"
            type="search"
            autoComplete="off"
            maxLength={100}
            value={text}
            onChange={(e) => onText(e.target.value)}
            // Enter ở ô tìm môn không phải là đăng bài.
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            placeholder="Gõ tên hoặc mã môn"
            className={FIELD}
          />
        )}
      </Field>
      {text.trim() && term && (
        <>
          <LoadState compact q={q} label="Đang tìm môn…" message="Không tìm được môn.">
            <TextSkeleton lines={2} />
          </LoadState>
          {q.data?.items.length === 0 && (
            <p role="status" className="text-sm text-muted">
              Không có môn nào khớp.
            </p>
          )}
          <ul className="flex flex-col">
            {q.data?.items.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onChange(c)}
                  className="min-h-11 w-full rounded-lg px-3 py-2 text-left break-words hover:bg-hover"
                >
                  {c.code} - {c.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
