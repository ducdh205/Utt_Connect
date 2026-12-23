'use client';

import { useId, useState } from 'react';
import { FEATURES } from './content';

/** Đường viền hình cánh hoa trong khung 100x100. */
function outline(petals: number, depth: number): string {
  const points = Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * Math.PI * 2;
    const r = (50 / (1 + depth)) * (1 + depth * Math.cos(petals * t));
    return `${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}

/** Chín khối tính năng và dòng giới thiệu khối vừa bấm; hai ô liền nhau trong lưới của `Hero`. */
export function FeatureBlocks() {
  const [picked, setPicked] = useState<(typeof FEATURES)[number]>();
  const id = useId();
  return (
    <>
      <p aria-live="polite" className="mt-4 min-h-12 max-w-[40ch] text-[0.9375rem] text-muted lg:text-[1.0625rem]">
        {picked ? (
          <>
            <b className="text-white">{picked.name}</b>: {picked.text}
          </>
        ) : (
          'Chạm vào từng khối để xem nó giúp gì cho bạn.'
        )}
      </p>
      <div
        role="group"
        aria-label="Chín tính năng"
        className="mx-auto mt-6 flex w-full max-w-[62rem] flex-wrap justify-center gap-3 lg:col-span-2"
      >
        {FEATURES.map((f, i) => {
          const path = outline(f.petals, f.depth);
          return (
            <button
              key={f.name}
              type="button"
              onClick={() => setPicked(f)}
              className="relative grid aspect-square w-[max(5rem,min(30%,11rem))] place-items-center rounded-full text-on-brand"
            >
              <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 h-full w-full">
                <clipPath id={`${id}${i}`}>
                  <path d={path} />
                </clipPath>
                <path d={path} className={f.fill} />
                <rect y="59" width="100" height="41" clipPath={`url(#${id}${i})`} className="fill-white opacity-[.42]" />
              </svg>
              <span
                className={`relative flex flex-col items-center gap-1 text-[0.8125rem] leading-tight font-bold transition-transform duration-(--t-spring) ease-(--spring) lg:text-base ${picked === f ? 'scale-[1.14]' : ''}`}
              >
                <f.icon aria-hidden className="h-7 w-7 lg:h-9 lg:w-9" />
                {f.name}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
