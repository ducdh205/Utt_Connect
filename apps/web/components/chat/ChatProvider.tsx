'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SOCKET_EVENTS, type MessageDto } from '@utt/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { addToThread, conversationsKey, meKey, syncAllThreads, threadKey } from '@/lib/chat';
import { onDelivered, startOutbox, stopOutbox } from '@/lib/outbox';
import { ensureConnected } from '@/lib/socket';

/** QueryClient + socket + hàng đợi gửi lại cho toàn bộ khu vực đã đăng nhập. */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  const router = useRouter();

  useEffect(() => {
    const socket = ensureConnected();
    const onNew = (m: MessageDto) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    };
    const onRemoved = ({ conversationId }: { conversationId: string }) => {
      qc.removeQueries({ queryKey: threadKey(conversationId) });
      void qc.invalidateQueries({ queryKey: conversationsKey });
      if (window.location.pathname === `/chat/${conversationId}`) router.replace('/chat');
    };
    const onConversationNew = () => void qc.invalidateQueries({ queryKey: conversationsKey });
    const onConnect = () => {
      void qc.invalidateQueries({ queryKey: conversationsKey });
      void syncAllThreads(qc);
    };
    socket.on(SOCKET_EVENTS.serverToClient.messageNew, onNew);
    socket.on(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
    socket.on(SOCKET_EVENTS.serverToClient.conversationNew, onConversationNew);
    socket.on('connect', onConnect);
    const offDelivered = onDelivered((m) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    });
    let alive = true;
    // Hàng đợi gửi lại gắn với người dùng hiện tại; biết "tôi là ai" rồi mới nạp.
    void qc
      .fetchQuery({ queryKey: meKey, queryFn: () => apiFetch<{ id: string; role: string }>('/me'), staleTime: Infinity })
      .then((me) => alive && startOutbox(me.id))
      .catch(() => undefined);
    return () => {
      alive = false;
      socket.off(SOCKET_EVENTS.serverToClient.messageNew, onNew);
      socket.off(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
      socket.off(SOCKET_EVENTS.serverToClient.conversationNew, onConversationNew);
      socket.off('connect', onConnect);
      offDelivered();
      stopOutbox();
    };
  }, [qc, router]);

  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
