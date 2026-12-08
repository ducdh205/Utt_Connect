'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SOCKET_EVENTS, type MessageDto } from '@utt/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { addToThread, conversationsKey, threadKey } from '@/lib/chat';
import { onDelivered, startOutbox } from '@/lib/outbox';
import { getSocket } from '@/lib/socket';


/** QueryClient + socket + hàng đợi gửi lại cho toàn bộ khu vực đã đăng nhập. */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const router = useRouter();

  useEffect(() => {
    const socket = getSocket();
    const onNew = (m: MessageDto) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    };
    const onRemoved = ({ conversationId }: { conversationId: string }) => {
      qc.removeQueries({ queryKey: threadKey(conversationId) });
      void qc.invalidateQueries({ queryKey: conversationsKey });
      if (window.location.pathname === `/chat/${conversationId}`) router.replace('/chat');
    };
    socket.on(SOCKET_EVENTS.serverToClient.messageNew, onNew);
    socket.on(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
    socket.on('connect', () => void qc.invalidateQueries({ queryKey: conversationsKey }));
    const offDelivered = onDelivered((m) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    });
    void startOutbox();
    return () => {
      socket.off(SOCKET_EVENTS.serverToClient.messageNew, onNew);
      socket.off(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
      offDelivered();
    };
  }, [qc, router]);

  return (
    <QueryClientProvider client={qc}>
      {children}
    </QueryClientProvider>
  );
}
