'use client';

import { QueryCache, QueryClient, QueryClientProvider, useQuery, type Query } from '@tanstack/react-query';
import { SOCKET_EVENTS, type MessageDto, type MessageUpdatedPayload } from '@utt/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { isDenied } from '@/components/ui/LoadState';
import { ApiError, apiFetch, setPageOwner } from '@/lib/api';
import {
  addToThread,
  conversationsKey,
  meKey,
  patchInThread,
  pinnedKey,
  pollKey,
  removeFromThread,
  syncAllThreads,
  threadKey,
} from '@/lib/chat';
import { onDelivered, startOutbox, stopOutbox } from '@/lib/outbox';
import { notificationsKey } from '@/lib/notifications';
import { pushQuery, registerServiceWorker } from '@/lib/push';
import { ensureConnected } from '@/lib/socket';

/** Chưa biết máy này còn nhận thông báo không thì cứ chừng này hỏi lại. */
const PUSH_RETRY_MS = 30_000;

/**
 * Đã bị từ chối (403, 404) thì lời từ chối đứng nguyên tới khi tải lại được. Nếu không, lỗi mạng ngay sau đó thế chỗ nó
 * và nội dung cũ, còn trong bộ nhớ của trang, hiện trở lại.
 */
function rememberDenied() {
  const denied = new WeakMap<Query<unknown, unknown, unknown>, Error>();
  return new QueryCache({
    onSuccess: (_, query) => void denied.delete(query),
    onError: (error, query) => {
      if (isDenied(error)) denied.set(query, error);
      else if (denied.has(query)) query.setState({ error: denied.get(query) });
    },
  });
}

/** QueryClient + socket + hàng đợi gửi lại cho toàn bộ khu vực đã đăng nhập. */
export function ChatProvider({ children }: { children: React.ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        queryCache: rememberDenied(),
        defaultOptions: {
          queries: {
            // Máy chủ đã từ chối (4xx) thì hỏi lại cũng vậy, chỉ bắt người dùng chờ. Trừ 401: thẻ khác có thể vừa đăng nhập lại.
            retry: (failures, e) =>
              failures < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401),
            // Mất mạng thì báo lỗi ngay, mặc định của thư viện là im lặng chờ có mạng (khung chờ quay mãi).
            networkMode: 'always',
            refetchOnReconnect: true,
          },
        },
      }),
  );
  const router = useRouter();
  // Ở đây để mở trang nào cũng nối lại thông báo đẩy của máy này.
  useQuery({ ...pushQuery, refetchInterval: (q) => q.state.status === 'error' && PUSH_RETRY_MS }, qc);

  useEffect(() => {
    const socket = ensureConnected();
    const onNew = (m: MessageDto) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    };
    const onUpdated = (u: MessageUpdatedPayload) => {
      if (u.hidden) {
        removeFromThread(qc, u.conversationId, u.id);
        void qc.invalidateQueries({ queryKey: ['search', 'messages'] });
      }
      if (u.pinnedAt !== undefined) {
        patchInThread(qc, u.conversationId, u.id, { pinnedAt: u.pinnedAt });
        void qc.invalidateQueries({ queryKey: pinnedKey(u.conversationId) });
      }
      if (u.editedAt) patchInThread(qc, u.conversationId, u.id, { body: u.body ?? '', editedAt: u.editedAt });
      if (u.pollId) void qc.invalidateQueries({ queryKey: pollKey(u.pollId) });
      void qc.invalidateQueries({ queryKey: conversationsKey });
    };
    const onRemoved = ({ conversationId }: { conversationId: string }) => {
      qc.removeQueries({ queryKey: threadKey(conversationId) });
      void qc.invalidateQueries({ queryKey: conversationsKey });
      if (window.location.pathname === `/chat/${conversationId}`) router.replace('/chat');
    };
    const onConversationNew = () => void qc.invalidateQueries({ queryKey: conversationsKey });
    const onNotification = () => void qc.invalidateQueries({ queryKey: notificationsKey });
    const onConnect = () => {
      void qc.invalidateQueries({ queryKey: notificationsKey });
      void qc.invalidateQueries({ queryKey: conversationsKey });
      // Có thể vừa đăng nhập lại ở thẻ khác: đăng ký đẩy phải gắn sang phiên mới.
      void qc.invalidateQueries({ queryKey: pushQuery.queryKey });
      // Tin ghim có thể vừa bị thu hồi lúc mất mạng.
      void qc.invalidateQueries({ queryKey: ['pinned'] });
      void syncAllThreads(qc);
    };
    socket.on(SOCKET_EVENTS.serverToClient.messageNew, onNew);
    socket.on(SOCKET_EVENTS.serverToClient.messageUpdated, onUpdated);
    socket.on(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
    socket.on(SOCKET_EVENTS.serverToClient.conversationNew, onConversationNew);
    socket.on(SOCKET_EVENTS.serverToClient.notificationNew, onNotification);
    socket.on('connect', onConnect);
    registerServiceWorker();
    const offDelivered = onDelivered((m) => {
      addToThread(qc, m);
      void qc.invalidateQueries({ queryKey: conversationsKey });
    });
    let alive = true;
    // Hàng đợi gửi lại gắn với người dùng hiện tại; biết "tôi là ai" rồi mới nạp.
    void qc
      .fetchQuery({
        queryKey: meKey,
        queryFn: () => apiFetch<{ id: string; role: string; status: string }>('/me'),
        staleTime: Infinity,
      })
      .then((me) => {
        if (!alive) return;
        setPageOwner(me.id);
        void startOutbox(me.id);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      socket.off(SOCKET_EVENTS.serverToClient.messageNew, onNew);
      socket.off(SOCKET_EVENTS.serverToClient.messageUpdated, onUpdated);
      socket.off(SOCKET_EVENTS.serverToClient.conversationRemoved, onRemoved);
      socket.off(SOCKET_EVENTS.serverToClient.conversationNew, onConversationNew);
      socket.off(SOCKET_EVENTS.serverToClient.notificationNew, onNotification);
      socket.off('connect', onConnect);
      offDelivered();
      stopOutbox();
    };
  }, [qc, router]);

  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}
