'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createSim, isResting, step, type Block, type Sim } from '@/lib/block-sim';
import { FEATURES } from './content';

const STEP = 1 / 120;

/** Đường viền hình cánh hoa trong khung 100x100. */
function outline(petals: number, depth: number): string {
  const points = Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * Math.PI * 2;
    const r = (50 / (1 + depth)) * (1 + depth * Math.cos(petals * t));
    return `${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}

/**
 * Cho các nút trong `group` rơi xuống đáy `stage`. Mỗi nút vẫn giữ chỗ trong lưới, chỉ dời bằng transform.
 * Chỉ đo bố cục khi cỡ khung đổi; đứng yên hoặc khuất màn hình thì ngừng tính. Trả về hàm dọn dẹp.
 */
function startFalling(stage: HTMLElement, group: HTMLElement): () => void {
  const buttons = [...group.children] as HTMLElement[];
  let homes: { x: number; y: number }[] = [];
  let sim: Sim | undefined;
  let previous: Block[] = [];
  let held: { block: Block; x: number; y: number; dx: number; dy: number } | undefined;
  let dragged = false;
  let visible = true;
  let frame = 0;
  let frames = 0;
  let last = 0;
  let due = 0;

  function tick(now: number) {
    frame = 0;
    if (!sim || !visible) return;
    due += Math.min(0.034, Math.max(0, (now - last) / 1000));
    last = now;
    for (; due >= STEP; due -= STEP) {
      if (held) {
        held.block.vx = (held.x - held.block.x) * 14;
        held.block.vy = (held.y - held.block.y) * 14;
      }
      step(sim, STEP);
    }
    sim.blocks.forEach((b, i) => {
      const [x, y] = [b.x - homes[i].x, b.y - homes[i].y];
      buttons[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${b.a.toFixed(3)}rad)`;
    });
    if (++frames % 30 === 0) {
      if (!held && isResting(sim, previous)) return;
      previous = sim.blocks.map((b) => ({ ...b }));
    }
    frame = requestAnimationFrame(tick);
  }

  /** Tính tiếp. Bỏ vị trí cũ: khối vừa được thả hay bấm chưa kịp dời thì không phải là đã nằm yên. */
  function wake() {
    previous = [];
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function measure() {
    const [width, height, r] = [stage.clientWidth, stage.clientHeight, buttons[0].offsetWidth / 2];
    homes = buttons.map((b) => ({ x: b.offsetLeft + r, y: b.offsetTop + r }));
    // Chữ phóng to, một hàng không đủ ba khối: để nguyên lưới.
    if (width < 6 * r) {
      sim = undefined;
      for (const b of buttons) b.style.transform = '';
    } else if (sim && width >= sim.width) {
      for (const b of sim.blocks) {
        b.x *= width / sim.width;
        b.y += height - sim.height;
        b.r = r;
      }
      Object.assign(sim, { width, height });
    } else {
      // Mới mở, hoặc khung hẹp lại: ép cả đống vào chỗ hẹp thì khối kẹt chồng lên nhau, nên xếp lại rồi cho rơi.
      sim = createSim(width, height, r, buttons.length);
      // Lưới đã hiện ra rồi (mạng chậm, khung hẹp lại): rơi từ chỗ trong lưới.
      if (getComputedStyle(group).opacity !== '0') {
        sim.blocks.forEach((b, i) => Object.assign(b, homes[i], { vx: 0, a: 0 }));
      }
    }
    group.style.animation = 'none';
    wake();
  }

  const blockAt = (e: Event) => sim?.blocks[buttons.findIndex((b) => b.contains(e.target as Node))];
  const listeners = new AbortController();
  const { signal } = listeners;

  group.addEventListener(
    'click',
    (e) => {
      const b = blockAt(e);
      // Vừa kéo xong thì không tính là bấm.
      if (dragged) e.stopPropagation();
      else if (sim && b) {
        const side = b.x < sim.width / 2 ? 1 : -1;
        b.vy = -Math.min(900, sim.height * 1.05);
        b.vx += 120 * side;
        b.w += 9 * side;
        wake();
      }
      dragged = false;
    },
    { capture: true, signal },
  );
  // Chuột và bút kéo được khối; ngón tay thì để cuộn trang.
  group.addEventListener(
    'pointerdown',
    (e) => {
      dragged = false;
      const block = blockAt(e);
      if (!block || e.pointerType === 'touch' || e.button !== 0) return;
      (e.target as Element).closest('button')!.setPointerCapture(e.pointerId);
      held = { block, x: block.x, y: block.y, dx: block.x - e.clientX, dy: block.y - e.clientY };
      wake();
    },
    { signal },
  );
  group.addEventListener(
    'pointermove',
    (e) => {
      if (!held) return;
      const [x, y] = [e.clientX + held.dx, e.clientY + held.dy];
      if (Math.hypot(x - held.x, y - held.y) > 8) dragged = true;
      held.x = x;
      held.y = y;
    },
    { signal },
  );
  const release = () => {
    held = undefined;
    wake();
  };
  for (const type of ['pointerup', 'pointercancel']) group.addEventListener(type, release, { signal });

  const resize = new ResizeObserver(measure);
  for (const el of [stage, group, buttons[0]]) resize.observe(el);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  });
  sight.observe(stage);

  return () => {
    cancelAnimationFrame(frame);
    listeners.abort();
    resize.disconnect();
    sight.disconnect();
  };
}

/**
 * Chín khối tính năng và dòng giới thiệu khối vừa bấm; hai ô liền nhau trong lưới của `Hero`.
 * Khối xếp thành lưới sẵn trong HTML, có JavaScript thì rơi xuống đáy thẻ <header> chứa nó.
 */
export function BlockStage() {
  const [picked, setPicked] = useState<(typeof FEATURES)[number]>();
  const id = useId();
  const caption = useRef<HTMLParagraphElement>(null);
  const group = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    return startFalling(group.current!.closest('header')!, group.current!);
  }, []);

  return (
    <>
      <p
        ref={caption}
        aria-live="polite"
        className="relative z-10 mt-4 min-h-12 max-w-[40ch] scroll-m-3 text-[0.9375rem] text-muted lg:text-[1.0625rem]"
      >
        {picked ? (
          <>
            <b className="text-white">{picked.name}</b>: {picked.text}
          </>
        ) : (
          'Chạm vào từng khối để xem nó giúp gì cho bạn.'
        )}
      </p>
      {/* Hiện chậm nửa giây: mã chạy kịp thì khối rơi từ trên xuống, không chớp qua dạng lưới. */}
      <div
        ref={group}
        role="group"
        aria-label="Chín tính năng"
        className="fade-in mx-auto mt-6 flex w-full max-w-[62rem] flex-wrap justify-center gap-3 [animation-delay:500ms] lg:col-span-2"
      >
        {FEATURES.map((f, i) => {
          const path = outline(f.petals, f.depth);
          return (
            <button
              key={f.name}
              type="button"
              aria-pressed={picked === f}
              onClick={() => {
                setPicked(f);
                // Màn hình thấp: dòng giới thiệu có thể đang nằm trên mép.
                caption.current?.scrollIntoView({ block: 'nearest' });
              }}
              className="relative grid aspect-square w-[max(5rem,min(30%,11rem,24svh))] touch-pan-y place-items-center rounded-full text-on-brand will-change-transform select-none focus-visible:z-1"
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
