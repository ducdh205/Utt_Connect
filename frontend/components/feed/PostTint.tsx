import type { Topic } from '@utt/shared';
import { petalPath } from '@/lib/shapes';

const COLORS: Record<Topic, [box: string, shape: string]> = {
  STUDY: ['bg-t-study', 'fill-t-study-2'],
  LIFE: ['bg-t-life', 'fill-t-life-2'],
  QA: ['bg-t-qa', 'fill-t-qa-2'],
  EVENT: ['bg-t-event', 'fill-t-event-2'],
  OTHER: ['bg-t-other', 'fill-t-other-2'],
};
const FLOWER = petalPath(6, 0.075);

/** Ô màu theo chủ đề, chứa chữ của bài ngắn. */
export function PostTint({ topic, children }: { topic: Topic; children: React.ReactNode }) {
  const [box, shape] = COLORS[topic];
  return (
    <div
      data-testid="post-tint"
      className={`relative flex min-h-[148px] items-center overflow-hidden rounded-2xl px-5 py-[22px] lg:min-h-[180px] lg:p-7 ${box}`}
    >
      <svg viewBox="0 0 100 100" aria-hidden className={`absolute -right-[34px] -bottom-[54px] size-[170px] ${shape}`}>
        <path d={FLOWER} />
      </svg>
      <p className="relative min-w-0 text-[1.375rem] leading-[1.36] font-semibold tracking-[-0.01em] wrap-anywhere whitespace-pre-wrap text-pretty text-ink lg:text-[1.5625rem]">
        {children}
      </p>
    </div>
  );
}
