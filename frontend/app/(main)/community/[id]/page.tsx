'use client';

import { useParams } from 'next/navigation';
import { CommunityDetail } from '@/components/community/CommunityDetail';

export default function CommunityPostPage() {
  const { id } = useParams<{ id: string }>();
  return <CommunityDetail key={id} id={id} />;
}
