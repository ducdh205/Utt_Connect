import { COMMUNITY_RULES, fieldLabel, PAY_UNIT_LABELS, type CommunityPostDto } from '@utt/shared';
import { formatVnd } from '@/lib/format';
import { formatDate } from '@/lib/time';

/** Các ô riêng của bài: bên đăng, giá hoặc lương, nơi, ngày, môn. Ô trống (bài cũ) thì không hiện. */
export function CommunityFacts({ post: p }: { post: CommunityPostDto }) {
  const rule = COMMUNITY_RULES[p.kind];
  const side = p.side && rule.sides?.[p.side];
  const facts: [label: string, value: string][] = [];
  if (rule.price && p.price !== null)
    facts.push([
      fieldLabel(rule.price, p.side),
      `${formatVnd(p.price)}${p.payUnit ? ` ${PAY_UNIT_LABELS[p.payUnit]}` : ''}`,
    ]);
  if (rule.place && p.place) facts.push([fieldLabel(rule.place, p.side), p.place]);
  if (rule.date && p.happenedOn) facts.push([fieldLabel(rule.date, p.side), formatDate(p.happenedOn)]);
  if (p.course) facts.push(['Môn', `${p.course.code} - ${p.course.name}`]);
  if (!side && facts.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
      {side && <span className="rounded-full bg-brand-soft px-2 text-sm font-semibold text-brand">{side}</span>}
      {side && rule.payUnit && p.price === null && <span className="font-semibold text-ink">Lương thỏa thuận</span>}
      {facts.map(([label, value]) => (
        <span key={label} className="min-w-0 break-words">
          {label}: <span className="font-semibold text-ink">{value}</span>
        </span>
      ))}
    </span>
  );
}
