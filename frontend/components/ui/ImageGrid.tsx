'use client';

/* eslint-disable @next/next/no-img-element */
import type { PostImageDto } from '@utt/shared';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Lưới ảnh tràn lề thẻ: 1 ảnh to; 2 ảnh hai cột; 3 ảnh = 1 to + 2 nhỏ; 4 ảnh 2×2. Bấm ảnh mở trình xem. */
export function ImageGrid({ images, alt }: { images: PostImageDto[]; alt: string }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const n = images.length;
  return (
    <>
      <div className={`grid gap-0.5 bg-surface ${n === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {images.map((img, i) => (
          <button
            key={img.id}
            type="button"
            aria-label={`Xem ảnh ${i + 1}/${n}`}
            onClick={() => setViewing(i)}
            className={`block overflow-hidden bg-canvas ${n === 3 && i === 0 ? 'col-span-2' : ''}`}
          >
            <FadeImage
              src={img.url}
              alt={alt}
              // Ảnh đơn không có khung cố định: cho trình duyệt biết tỉ lệ để chừa chỗ trước khi tải xong.
              width={img.width ?? undefined}
              height={img.height ?? undefined}
              className={`w-full object-cover ${n === 1 ? 'max-h-[600px]' : n === 3 && i === 0 ? 'aspect-[2/1]' : 'aspect-square'}`}
            />
          </button>
        ))}
      </div>
      {viewing !== null && <ImageViewer images={images} start={viewing} alt={alt} onClose={() => setViewing(null)} />}
    </>
  );
}

/** Ảnh mờ dần vào khi tải xong (hoặc hỏng, để còn thấy chữ thay thế). Ảnh có sẵn trong bộ nhớ thì hiện ngay. */
function FadeImage({ className, ...img }: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [shown, setShown] = useState(false);
  const show = () => setShown(true);
  return (
    <img
      {...img}
      loading="lazy"
      ref={(el) => {
        if (el?.complete) show();
      }}
      onLoad={show}
      onError={show}
      className={`transition-opacity duration-300 ${shown ? '' : 'opacity-0'} ${className}`}
    />
  );
}

function ImageViewer({
  images,
  start,
  alt,
  onClose,
}: {
  images: { id: string; url: string }[];
  start: number;
  alt: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(start);
  const n = images.length;
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const go = (d: number) => setI((v) => (v + d + n) % n);
  return (
    <dialog
      ref={ref}
      aria-label="Xem ảnh"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1);
        if (e.key === 'ArrowRight') go(1);
      }}
      className="fade-in m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 backdrop:bg-transparent"
    >
      <div className="relative flex h-full w-full items-center justify-center">
        <img src={images[i].url} alt={alt} className="max-h-full max-w-full object-contain" />
        <button
          type="button"
          aria-label="Đóng"
          onClick={() => ref.current?.close()}
          className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-white"
        >
          <X size={24} aria-hidden />
        </button>
        {n > 1 && (
          <>
            <button
              type="button"
              aria-label="Ảnh trước"
              onClick={() => go(-1)}
              className="absolute left-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white"
            >
              <ChevronLeft size={28} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Ảnh sau"
              onClick={() => go(1)}
              className="absolute right-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-white"
            >
              <ChevronRight size={28} aria-hidden />
            </button>
            <p className="absolute bottom-4 rounded-full bg-white/20 px-3 text-white">
              {i + 1}/{n}
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
