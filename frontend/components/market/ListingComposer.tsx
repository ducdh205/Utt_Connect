'use client';

import {
  LISTING_CATEGORIES,
  LISTING_CATEGORY_MAX,
  LISTING_DESCRIPTION_MAX,
  LISTING_PHOTOS_MAX,
  LISTING_TITLE_MAX,
  type AttachmentDto,
  type ListingDto,
} from '@utt/shared';
import { ImagePlus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useModalDialog } from '@/lib/dialog';
import { formatVnd, parseVnd } from '@/lib/format';

export interface CourseOption {
  id: string;
  code: string;
  name: string;
}

/**
 * Đăng tin bán trong <dialog> gốc: tiêu đề, giá, loại hàng, mô tả, môn (tùy chọn), tối đa 4 ảnh.
 * Có `listing` thì là "Sửa tin": sửa tiêu đề, giá, loại hàng, mô tả (ảnh và môn giữ nguyên).
 */
export function ListingComposer({
  open,
  courses = [],
  listing,
  onClose,
  onCreated,
}: {
  open: boolean;
  courses?: CourseOption[];
  listing?: ListingDto;
  onClose: () => void;
  onCreated: (l: ListingDto) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<string>(LISTING_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState('');
  const [photos, setPhotos] = useState<AttachmentDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ref = useModalDialog(open, () => {
    setError(null);
    if (!listing) return;
    setTitle(listing.title);
    setPrice(listing.price.toLocaleString('vi-VN'));
    setCategory(listing.category);
    setDescription(listing.description);
  });
  const parsed = parseVnd(price);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    if (photos.length + files.length > LISTING_PHOTOS_MAX) {
      setError(`Mỗi tin tối đa ${LISTING_PHOTOS_MAX} ảnh.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const uploaded: AttachmentDto[] = [];
      for (const file of files) {
        const form = new FormData();
        form.append('file', file);
        uploaded.push(await apiFetch<AttachmentDto>('/uploads', { method: 'POST', body: form }));
      }
      setPhotos((l) => [...l, ...uploaded]);
    } catch (err) {
      setError(errorMessage(err, 'Không tải được ảnh lên.'));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (parsed === null) {
      setError('Chưa hiểu giá bạn nhập. Ví dụ: 50000, 50.000 hoặc 50k.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const l = listing
        ? await apiFetch<ListingDto>(`/market/listings/${listing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ title, price: parsed, category, description }),
          })
        : await apiFetch<ListingDto>('/market/listings', {
            method: 'POST',
            body: JSON.stringify({
              title,
              price: parsed,
              category,
              description,
              courseId: courseId || undefined,
              photoIds: photos.map((p) => p.id),
            }),
          });
      if (!listing) {
        setTitle('');
        setPrice('');
        setDescription('');
        setCourseId('');
        setPhotos([]);
      }
      onCreated(l);
      ref.current?.close();
    } catch (err) {
      setError(errorMessage(err, listing ? 'Không lưu được tin.' : 'Không đăng được tin.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-label={listing ? 'Sửa tin bán' : 'Đăng tin bán'}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-0 w-full max-w-none overflow-y-auto bg-surface p-0 text-ink backdrop:bg-surface/70 max-lg:h-dvh max-lg:max-h-none lg:m-auto lg:max-h-[90dvh] lg:max-w-[500px] lg:rounded-lg lg:shadow-[0_12px_28px_rgb(0_0_0/0.2)]"
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xl font-bold text-ink">{listing ? 'Sửa tin bán' : 'Đăng tin bán'}</p>
          <button
            type="button"
            aria-label="Đóng"
            onClick={() => ref.current?.close()}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-hover text-muted"
          >
            <X size={22} aria-hidden />
          </button>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Tiêu đề</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={LISTING_TITLE_MAX}
            required
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Giá (đồng)</span>
          <input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputMode="decimal"
            required
            placeholder="Ví dụ: 50.000 hoặc 50k"
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
          />
          {price.trim() && (
            <span data-testid="price-preview" className="text-sm text-muted">
              {parsed === null
                ? 'Chưa hiểu giá này — thử 50000, 50.000 hoặc 50k.'
                : parsed === 0
                  ? 'Cho tặng miễn phí'
                  : `= ${formatVnd(parsed)}`}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Loại hàng</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
          >
            {LISTING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.slice(0, LISTING_CATEGORY_MAX)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-bold">Mô tả (tùy chọn)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={LISTING_DESCRIPTION_MAX}
            rows={3}
            placeholder="Tình trạng, nơi giao, cách liên hệ…"
            className="resize-y rounded-lg border border-line bg-surface px-3 py-2 text-base"
          />
        </label>
        {!listing && (
          <label className="flex flex-col gap-1">
            <span className="font-bold">Môn học (tùy chọn)</span>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
            >
              <option value="">Không thuộc môn nào</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <li key={p.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/attachments/${p.id}/content`}
                  alt={p.name}
                  className="h-20 w-20 rounded-lg border border-line object-cover"
                />
                <button
                  type="button"
                  aria-label={`Bỏ ảnh ${p.name}`}
                  onClick={() => setPhotos((l) => l.filter((x) => x.id !== p.id))}
                  className="absolute -top-3 -right-3 flex h-11 w-11 items-center justify-center"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-on-brand">
                    <X size={14} aria-hidden />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          multiple
          hidden
          onChange={(e) => void pick(e)}
          data-testid="listing-photos"
        />
        <div className="flex items-center justify-between gap-2">
          {listing ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy || photos.length >= LISTING_PHOTOS_MAX}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 disabled:opacity-50"
            >
              <ImagePlus size={20} aria-hidden className="text-brand" />
              Thêm ảnh ({photos.length}/{LISTING_PHOTOS_MAX})
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !title.trim() || !price.trim()}
            className="min-h-11 rounded-lg bg-accent px-6 font-bold text-on-accent disabled:opacity-50"
          >
            {listing ? 'Lưu' : 'Đăng tin'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
