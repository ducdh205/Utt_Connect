'use client';

import { useParams } from 'next/navigation';
import { ListingDetail } from '@/components/market/ListingDetail';

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  return <ListingDetail key={id} id={id} />;
}
