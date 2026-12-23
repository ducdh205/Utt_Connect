'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { GroupView } from '@/components/groups/GroupView';

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <GroupView key={id} id={id} />
    </Suspense>
  );
}
