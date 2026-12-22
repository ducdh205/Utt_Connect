'use client';

import { useParams } from 'next/navigation';
import { ChatLayout } from '@/components/chat/ChatLayout';
import { Thread } from '@/components/chat/Thread';

export default function ChatThreadPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <ChatLayout activeId={id}>
      <Thread key={id} id={id} />
    </ChatLayout>
  );
}
