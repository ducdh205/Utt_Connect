import { Suspense } from 'react';
import { GroupsView } from '@/components/groups/GroupsView';

export default function GroupsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <GroupsView />
    </Suspense>
  );
}
