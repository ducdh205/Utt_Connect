import { Suspense } from 'react';
import { GroupListSkeleton } from '@/components/groups/GroupCard';
import { GroupsView } from '@/components/groups/GroupsView';

export default function GroupsPage() {
  return (
    <Suspense fallback={<GroupListSkeleton />}>
      <GroupsView />
    </Suspense>
  );
}
