'use client';

import { FileText, Megaphone, ShoppingBag, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { DAY } from './content';
import { DayBox, IconBox, SampleCard } from './SampleCard';

/** Cảnh mẫu của từng mốc, cùng thứ tự với `DAY`. */
const SCENES = [
  <>
    <SampleCard lead={<IconBox icon={Megaphone} />} title="Đổi phòng buổi thứ Năm" note="Thông báo · Cơ sở dữ liệu" />
    <SampleCard lead={<DayBox day="T6" soon />} title="Bài tập 3: chuẩn hóa 3NF" note="Còn 2 ngày" strong />
  </>,
  <>
    <SampleCard lead={<Avatar name="Trần Quân" />} title="Khi nào một bảng đạt 3NF?" note="Hỏi đáp · 3 trả lời" />
    <SampleCard lead={<IconBox icon={FileText} />} title="Slide chương 4: Chuẩn hóa" note="PDF · Phạm Thanh Lộc · Cả môn" />
  </>,
  <>
    <SampleCard lead={<IconBox icon={ShoppingBag} />} title="Máy tính cầm tay, còn mới" note="250.000 đ" strong />
    <SampleCard lead={<IconBox icon={Users} />} title="Hội chạy bộ buổi sáng" note="Hội nhóm · Bài mới được ghim" />
  </>,
  <div className="flex flex-col gap-2 rounded-2xl bg-raised p-4 text-ink shadow-float">
    <span className="text-sm text-muted">Ngô Hải Hòa</span>
    <div className="flex flex-wrap items-end gap-2">
      <Avatar name="Ngô Hải Hòa" size="sm" />
      <p className="max-w-[max(8rem,100%-2.5rem)] min-w-0 rounded-2xl rounded-bl-md bg-hover px-3.5 py-2">Họp nhóm 8 giờ tối được không?</p>
    </div>
    <p className="self-end rounded-2xl rounded-br-md bg-brand px-3.5 py-2 text-on-brand">Được, để mình gửi file ERD</p>
    <span className="self-end text-sm text-muted">đã xem bởi 3/4 · 16:32</span>
  </div>,
  <div className="flex flex-col gap-2 rounded-2xl bg-raised p-4 text-ink shadow-float">
    <b className="text-info">Phụ thuộc bắc cầu là gì?</b>
    <p>Theo tài liệu môn học: A quyết định B, B quyết định C, nên A quyết định C qua B.</p>
    <span className="flex items-center gap-2 text-sm font-semibold">
      <FileText size={18} className="shrink-0" />
      Slide chương 4, trang 12
    </span>
  </div>,
];

const NIGHT = DAY.length - 1;

/** Năm lớp trời chồng nhau, chỉ lớp của mốc `at` hiện rõ. */
function Skies({ at }: { at: number }) {
  return DAY.map((step, i) => (
    <div
      key={step.time}
      data-sky={i}
      className={`absolute inset-0 transition-opacity duration-700 ease-linear ${step.sky} ${i === at ? '' : 'opacity-0'}`}
    />
  ));
}

/** Khung trời của mốc `at`: đồng hồ, mặt trời, thẻ mẫu. `live`: dựng cả năm mốc để đổi qua lại. */
function Scene({ at, live, className = '' }: { at: number; live?: boolean; className?: string }) {
  return (
    <div
      aria-hidden
      className={`min-h-80 overflow-hidden pt-4 pb-8 lg:px-12 lg:pt-6 lg:pb-16 ${live ? 'px-5 lg:overflow-visible' : `rounded-3xl px-[min(1rem,5vw)] lg:rounded-[32px] ${DAY[at].sky}`} ${className}`}
    >
      {live && (
        <div className="lg:hidden">
          <Skies at={at} />
        </div>
      )}
      <div className="relative flex gap-4">
        <p
          key={DAY[at].time}
          data-testid={live ? 'day-clock' : undefined}
          className={`text-4xl font-extrabold tracking-tight tabular-nums lg:text-6xl ${at === NIGHT ? 'text-white' : 'text-on-sky'} ${live ? 'fade-in [animation-delay:200ms]' : ''}`}
        >
          {DAY[at].time}
        </p>
        {/* Mặt trời chỉ đi trong quãng còn lại bên phải đồng hồ nên không bao giờ nằm sau chữ. */}
        <div className="relative flex-1">
          <div
            className={`absolute top-0 right-20 left-0 transition-transform duration-900 ease-(--ease-out) lg:right-32 ${DAY[at].sun}`}
          >
            {['bg-accent', 'bg-white'].map((fill, moon) => (
              <div
                key={fill}
                data-sun
                className={`absolute h-20 w-20 rounded-full transition-opacity duration-700 lg:h-32 lg:w-32 ${fill} ${(at === NIGHT) === !!moon ? '' : 'opacity-0'}`}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="relative mt-5 grid lg:mt-16">
        {SCENES.map(
          (cards, i) =>
            (live || i === at) && (
              <div
                key={i}
                className={`col-start-1 row-start-1 grid min-w-0 content-start gap-3 transition-[opacity,translate] duration-500 ease-(--ease-out) ${i === at ? '' : i < at ? '-translate-y-11 opacity-0' : 'translate-y-11 opacity-0'}`}
              >
                {cards}
              </div>
            ),
        )}
      </div>
    </div>
  );
}

/**
 * Năm mốc trong ngày. HTML gốc: mốc nào có khung trời của mốc đó. Khi màn hình đủ cao, một khung trời duy nhất
 * bám theo tay cuộn, đi từ chỗ khung đầu tới chỗ khung cuối và đổi theo mốc đang đọc; các khung gốc ẩn đi nhưng vẫn giữ chỗ.
 */
export function DaySection() {
  const list = useRef<HTMLDivElement>(null);
  /** Quãng đường của khung trời, tính từ mép trên và mép dưới danh sách; chưa có là đang hiện bố cục gốc. */
  const [track, setTrack] = useState<{ top: number; bottom: number; stick: number }>();
  const [at, setAt] = useState(0);
  const live = !!track;

  useEffect(() => {
    const box = list.current!;
    const articles = [...box.querySelectorAll('article')];
    const texts = articles.map((a) => a.firstElementChild as HTMLElement);
    const scenes = articles.map((a) => a.lastElementChild as HTMLElement);

    function measure() {
      const screen = document.documentElement.clientHeight;
      const height = Math.max(...scenes.map((s) => s.offsetHeight));
      const wide = matchMedia('(min-width: 1024px)').matches;
      // Điện thoại: chữ đọc ở phần còn lại bên dưới khung trời.
      const room = screen - height - (wide ? 0 : Math.max(...texts.map((t) => t.offsetHeight)) + 48);
      const [first, final] = [scenes[0], scenes[NIGHT]];
      setTrack(
        room < 0 || height - first.offsetHeight > 24
          ? undefined
          : {
              top: first.offsetTop,
              bottom: box.offsetHeight - final.offsetTop - final.offsetHeight,
              stick: wide ? room / 2 : 0,
            },
      );
    }
    const resize = new ResizeObserver(measure);
    resize.observe(box);
    window.addEventListener('resize', measure);

    // Mốc đang đọc là mốc cuối cùng đã lên khỏi mép dưới. Vùng xét kéo dài vô tận lên trên nên nhảy cóc vẫn đúng.
    const reached = DAY.map(() => false);
    const reading = new IntersectionObserver(
      (entries) => {
        for (const e of entries) reached[texts.indexOf(e.target as HTMLElement)] = e.isIntersecting;
        setAt(Math.max(0, reached.lastIndexOf(true)));
      },
      { rootMargin: '1000000px 0px -15% 0px' },
    );
    for (const text of texts) reading.observe(text);

    return () => {
      resize.disconnect();
      window.removeEventListener('resize', measure);
      reading.disconnect();
    };
  }, []);

  const onSky = live ? 'day-text' : '';
  return (
    <section id="ngay" className="relative isolate">
      {live && (
        <div className="absolute inset-0 -z-10 hidden lg:block">
          <div className="sticky top-0 h-svh">
            <Skies at={at} />
          </div>
        </div>
      )}
      <div className="mx-auto max-w-[1180px] px-5 pt-16 lg:pt-26 lg:pb-10">
        <h2
          data-night={at === NIGHT}
          className={`rise text-[clamp(2rem,8.6vw,3rem)] leading-tight font-extrabold tracking-tight ${onSky}`}
        >
          Một ngày ở trường
        </h2>
        <div ref={list} className="relative">
          {DAY.map((step, i) => (
            <article
              key={step.time}
              className="grid grid-cols-1 items-center gap-6 py-8 lg:min-h-[86svh] lg:grid-cols-[1fr_1.15fr] lg:gap-18 lg:py-12"
            >
              <div data-night={at === NIGHT} className={onSky}>
                <p className="mb-1.5 font-bold text-info lg:text-lg">{step.time}</p>
                <h3 className="mb-2.5 text-2xl leading-tight font-extrabold tracking-tight text-balance lg:text-4xl">
                  {step.title}
                </h3>
                <p className="max-w-[44ch] text-[1.0625rem] text-muted lg:text-lg">{step.text}</p>
              </div>
              <Scene at={i} className={`relative -order-1 lg:order-none ${live ? 'invisible' : ''}`} />
            </article>
          ))}
          {track && (
            <div
              className="pointer-events-none absolute -inset-x-5 lg:inset-x-0 lg:grid lg:grid-cols-[1fr_1.15fr] lg:gap-18"
              style={{ top: track.top, bottom: track.bottom, '--stick': `${track.stick}px` } as React.CSSProperties}
            >
              <div className="h-full lg:col-start-2">
                <Scene at={at} live className="sticky top-(--stick)" />
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
