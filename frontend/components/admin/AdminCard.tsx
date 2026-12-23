'use client';

export function AdminCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-2 rounded-2xl bg-surface p-4"
    >
      <h2 className="text-lg font-bold text-brand">{title}</h2>
      {children}
    </section>
  );
}
