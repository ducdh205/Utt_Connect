'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { GroupSkeleton, GroupView } from '@/components/groups/GroupView';

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense fallback={<GroupSkeleton />}>
      <GroupView key={id} id={id} />
    </Suspense>
  );
}
