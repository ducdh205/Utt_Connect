import { Suspense } from 'react';
import { CommunitySkeletons } from '@/components/community/CommunityCard';
import { CommunityView } from '@/components/community/CommunityView';

export default function CommunityPage() {
  return (
    <Suspense fallback={<CommunitySkeletons />}>
      <CommunityView />
    </Suspense>
  );
}
