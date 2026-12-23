import type { LucideIcon } from 'lucide-react';

/** Ô vuông có biểu tượng ở đầu thẻ mẫu. */
export function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
      <Icon size={22} />
    </span>
  );
}

/** Ô thứ trong tuần của một hạn; `soon` là hạn gần. */
export function DayBox({ day, soon }: { day: string; soon?: boolean }) {
  return (
    <span
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg font-extrabold ${soon ? 'bg-accent text-on-accent' : 'bg-brand text-on-brand'}`}
    >
      {day}
    </span>
  );
}

/** Thẻ mẫu ở trang giới thiệu: chỉ để nhìn, khung bao ngoài phải có aria-hidden. */
export function SampleCard({
  lead,
  title,
  note,
  strong,
}: {
  lead: React.ReactNode;
  title: string;
  note: string;
  /** Dòng dưới là hạn gần hoặc giá tiền. */
  strong?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-raised px-4 py-3.5 text-ink shadow-float">
      {lead}
      <span className="flex-1 basis-36">
        <b className="block leading-snug">{title}</b>
        <span className={`text-sm ${strong ? 'font-bold text-accent-ink' : 'text-muted'}`}>{note}</span>
      </span>
    </div>
  );
}
