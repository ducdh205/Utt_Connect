'use client';

import { useQuery } from '@tanstack/react-query';
import { isStaff, type Page, type ReportDto } from '@utt/shared';
import { useState } from 'react';
import { StaffOnly } from '@/components/shell/StaffOnly';
import { Card } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';
import { apiFetch } from '@/lib/api';
import { reportsKey, targetKey } from '@/components/moderation/common';
import { OpenQueue } from '@/components/moderation/OpenQueue';
import { ReportHistory } from '@/components/moderation/ReportHistory';
import { Restrictions } from '@/components/moderation/Restrictions';

type Tab = 'open' | 'done' | 'restrictions';

function Moderation() {
  const [tab, setTab] = useState<Tab>('open');
  const open = useQuery({
    queryKey: [...reportsKey, 'OPEN'],
    queryFn: () => apiFetch<Page<ReportDto>>('/moderation/reports?status=OPEN&limit=50'),
  });
  const waiting = open.data && new Set(open.data.items.map(targetKey)).size;
  return (
    <>
      <Card className="more-right overflow-hidden">
        <Tabs<Tab>
          label="Mục kiểm duyệt"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'open', label: `Đang chờ${waiting === undefined ? '' : ` (${waiting})`}` },
            { value: 'done', label: 'Đã xử lý' },
            { value: 'restrictions', label: 'Đang hạn chế' },
          ]}
        />
      </Card>
      {tab === 'open' && <OpenQueue q={open} />}
      {tab === 'done' && <ReportHistory />}
      {tab === 'restrictions' && <Restrictions />}
    </>
  );
}

export default function ModerationPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Kiểm duyệt</h1>
      <StaffOnly allow={isStaff} reason="Chỉ điều hành viên hoặc quản trị viên mới được vào trang này.">
        <Moderation />
      </StaffOnly>
    </section>
  );
}
