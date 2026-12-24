import { Card } from '@/components/ui/Card';

export function AdminCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card as="section" aria-label={title} className="flex flex-col gap-2 p-4">
      <h2 className="text-lg font-bold text-brand">{title}</h2>
      {children}
    </Card>
  );
}
