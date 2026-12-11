'use client';

import { useParams } from 'next/navigation';
import { PageView } from '@/components/pages/PageView';

export default function OfficialPage() {
  const { id } = useParams<{ id: string }>();
  return <PageView key={id} id={id} />;
}
