'use client';

import { useQuery } from '@tanstack/react-query';
import {
  COMMUNITY_KIND_LABELS,
  COMMUNITY_PRICE_MAX,
  COMMUNITY_RULES,
  COMMUNITY_SIDE_LABEL,
  COMMUNITY_SIDES,
  parseVnd,
  type CommunityPostDto,
  type CommunitySide,
} from '@utt/shared';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/SearchField';
import { apiFetch } from '@/lib/api';
import {
  COMMUNITY_SEARCH_MAX,
  communityKeys,
  filtersPrice,
  filterUrl,
  isFiltering,
  noFilter,
  type CommunityFilter,
} from '@/lib/community';
import { formatVnd } from '@/lib/format';

const TYPING_MS = 300;
const FIELD = 'min-h-11 w-full min-w-0 rounded-lg border border-field bg-surface px-3 text-base';

const amount = (n: number | null) => n?.toLocaleString('vi-VN') ?? '';
const draftOf = (f: CommunityFilter) => ({ q: f.q, from: amount(f.from), to: amount(f.to) });

/** Số tiền trong ô: trống là null, không dùng được thì là câu báo lỗi. */
function readAmount(text: string): number | null | string {
  if (!text.trim()) return null;
  const n = parseVnd(text);
  if (n === null) return 'Chưa hiểu số tiền này. Ví dụ: 2tr5 hoặc 2.500.000.';
  return n > COMMUNITY_PRICE_MAX ? `Nhiều nhất là ${formatVnd(COMMUNITY_PRICE_MAX)}.` : n;
}

/** Ô tìm và bộ lọc của một mục. Chữ đang gõ giữ ở đây, ngừng gõ một lúc thì mới báo ra bằng `onChange`. */
export function CommunityFilters({
  filter,
  onChange,
}: {
  filter: CommunityFilter;
  onChange: (f: CommunityFilter) => void;
}) {
  const { kind } = filter;
  const rule = COMMUNITY_RULES[kind];
  const url = filterUrl(filter);
  const [draft, setDraft] = useState(() => draftOf(filter));
  const [open, setOpen] = useState(false);
  const panel = useId();
  /** Địa chỉ mà chữ trong các ô đang khớp với. */
  const synced = useRef(url);

  const from = readAmount(draft.from);
  const to = readAmount(draft.to);
  const crossed = typeof from === 'number' && typeof to === 'number' && from > to;

  function apply(next: CommunityFilter) {
    synced.current = filterUrl(next);
    onChange(next);
  }

  // Bộ lọc đổi từ nơi khác (nút quay lại, "Xóa bộ lọc") thì ô đổi theo; do chính các ô này thì chữ đang gõ giữ nguyên.
  useEffect(() => {
    if (url === synced.current) return;
    synced.current = url;
    setDraft(draftOf(filter));
  }, [url]);

  useEffect(() => {
    const usable = typeof from !== 'string' && typeof to !== 'string' && !crossed;
    const next = { ...filter, q: draft.q.trim(), ...(usable && { from, to }) };
    if (filterUrl(next) === url) return;
    const t = setTimeout(() => apply(next), TYPING_MS);
    // Vừa gõ xong đã bấm một bài: đổi địa chỉ lúc trang bài đang mở thì router bỏ luôn việc mở trang.
    const onClick = (e: MouseEvent) => e.target instanceof Element && e.target.closest('a') && clearTimeout(t);
    document.addEventListener('click', onClick, { capture: true });
    return () => {
      clearTimeout(t);
      document.removeEventListener('click', onClick, { capture: true });
    };
  }, [draft, url]);

  const courses = useQuery({
    queryKey: communityKeys.courses(kind),
    queryFn: () => apiFetch<{ items: NonNullable<CommunityPostDto['course']>[] }>(`/community/courses?kind=${kind}`),
    enabled: rule.course,
  });

  const count = [filter.side, filter.from ?? filter.to, filter.course || null].filter((v) => v !== null).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <SearchField
          label={`Tìm trong mục ${COMMUNITY_KIND_LABELS[kind]}`}
          placeholder={`Tìm trong ${COMMUNITY_KIND_LABELS[kind]}`}
          maxLength={COMMUNITY_SEARCH_MAX}
          value={draft.q}
          onChange={(q) => setDraft((d) => ({ ...d, q }))}
          className="min-w-0 flex-1 bg-surface"
        />
        <Button
          variant="outline"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
          className="shrink-0 lg:hidden"
        >
          <SlidersHorizontal size={18} aria-hidden />
          Lọc{count > 0 && ` (${count})`}
        </Button>
      </div>
      <div
        id={panel}
        className={`${open ? 'flex' : 'hidden lg:flex'} flex-wrap items-start gap-2 rounded-2xl bg-surface p-3`}
      >
        {rule.sides && (
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <span className="text-sm font-bold">{COMMUNITY_SIDE_LABEL}</span>
            <select
              value={filter.side ?? ''}
              onChange={(e) => apply({ ...filter, side: (e.target.value || null) as CommunitySide | null })}
              className={FIELD}
            >
              <option value="">Tất cả</option>
              {COMMUNITY_SIDES.map((s) => (
                <option key={s} value={s}>
                  {rule.sides![s]}
                </option>
              ))}
            </select>
          </label>
        )}
        {filtersPrice(kind) && (
          <div className="flex min-w-0 flex-1 basis-72 gap-2">
            <AmountField
              label="Giá từ"
              text={draft.from}
              amount={from}
              error={crossed ? '"Giá từ" đang lớn hơn "Giá đến".' : undefined}
              onChange={(v) => setDraft((d) => ({ ...d, from: v }))}
            />
            <AmountField
              label="Giá đến"
              text={draft.to}
              amount={to}
              onChange={(v) => setDraft((d) => ({ ...d, to: v }))}
            />
          </div>
        )}
        {rule.course && (
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <span className="text-sm font-bold">Môn học</span>
            <select
              value={filter.course}
              onChange={(e) => apply({ ...filter, course: e.target.value })}
              className={FIELD}
            >
              <option value="">Tất cả</option>
              {courses.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {isFiltering(filter) && (
          <div className="flex flex-col gap-1">
            {/* Chừa chỗ bằng dòng nhãn để nút thẳng hàng với các ô. */}
            <span aria-hidden className="hidden text-sm lg:block">
              &nbsp;
            </span>
            <Button variant="quiet" onClick={() => onChange(noFilter(kind))}>
              Xóa bộ lọc
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Ô số tiền gõ theo thói quen ("2tr5"), hiện số đã hiểu hoặc lỗi ngay bên dưới. */
function AmountField({
  label,
  text,
  amount: n,
  error = typeof n === 'string' ? n : undefined,
  onChange,
}: {
  label: string;
  text: string;
  amount: number | null | string;
  error?: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">{label}</span>
        <input
          value={text}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Ví dụ: 2tr5"
          aria-invalid={!!error}
          aria-describedby={id}
          className={FIELD}
        />
      </label>
      <p id={id} className={`text-sm ${error ? 'font-semibold text-bad' : 'text-muted'}`}>
        {error ?? (typeof n === 'number' && `= ${n.toLocaleString('vi-VN')} ₫`)}
      </p>
    </div>
  );
}
