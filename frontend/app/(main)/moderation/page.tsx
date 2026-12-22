'use client';

import { useQuery } from '@tanstack/react-query';
import { isStaff, type Page, type ReportDto } from '@utt/shared';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { reportsKey } from '@/components/moderation/common';
import { OpenQueue } from '@/components/moderation/OpenQueue';
import { ReportHistory } from '@/components/moderation/ReportHistory';
import { Restrictions } from '@/components/moderation/Restrictions';

type Tab = 'open' | 'done' | 'restrictions';

const TABS: { id: Tab; label: string }[] = [
  { id: 'open', label: 'Đang chờ' },
  { id: 'done', label: 'Đã xử lý' },
  { id: 'restrictions', label: 'Đang hạn chế' },
];

export default function ModerationPage() {
  const { data: me, isPending } = useMe();
  const allowed = isStaff(me?.role);
  const [tab, setTab] = useState<Tab>('open');
  const open = useQuery({
    queryKey: [...reportsKey, 'OPEN'],
    enabled: allowed,
    queryFn: () => apiFetch<Page<ReportDto>>('/moderation/reports?status=OPEN&limit=50'),
  });

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Kiểm duyệt</h1>
      {isPending && <p className="text-muted">Đang tải...</p>}
      {me && !allowed && <p role="alert">Chỉ điều hành viên hoặc quản trị viên mới được vào trang này.</p>}
      {allowed && (
        <>
          <div role="tablist" aria-label="Mục kiểm duyệt" className="flex gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-11 flex-1 rounded-lg border px-2 font-semibold ${tab === t.id ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface text-brand'}`}
              >
                {t.label}
                {t.id === 'open' && open.data
                  ? ` (${new Set(open.data.items.map((r) => `${r.targetType}:${r.targetId}`)).size})`
                  : ''}
              </button>
            ))}
          </div>
          {tab === 'open' && <OpenQueue q={open} />}
          {tab === 'done' && <ReportHistory />}
          {tab === 'restrictions' && <Restrictions />}
        </>
      )}
    </section>
  );
}
