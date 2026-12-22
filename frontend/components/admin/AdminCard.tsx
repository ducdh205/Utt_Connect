'use client';

export function AdminCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-2 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4"
    >
      <h2 className="text-lg font-bold text-brand">{title}</h2>
      {children}
    </section>
  );
}
