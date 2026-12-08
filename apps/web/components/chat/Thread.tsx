'use client';

import { useQuery } from '@tanstack/react-query';
import type { ConversationDto, MessageDto } from '@utt/shared';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { conversationsKey, markReadOnServer, useConversation, useConversations } from '@/lib/chat';
import { discard, getServerSnapshot, getSnapshot, retry, subscribe } from '@/lib/outbox';
import { formatTime } from '@/lib/time';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';
import { useQueryClient } from '@tanstack/react-query';

export function Thread({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data, error, isLoading, loadOlder } = useConversation(id);
  const { data: conversations } = useConversations();
  const { data: me } = useQuery({ queryKey: ['me'], queryFn: () => apiFetch<{ id: string }>('/me'), staleTime: Infinity });
  const outbox = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const loadingOlder = useRef(false);
  const prevHeight = useRef(0);
  const lastRead = useRef<string | null>(null);

  const conv: ConversationDto | undefined = conversations?.find((c) => c.id === id);
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const delivered = useMemo(() => new Set(messages.map((m) => m.clientId)), [messages]);
  const pending = outbox.filter((e) => e.conversationId === id && !delivered.has(e.clientId));
  const isGroup = conv ? conv.type !== 'DIRECT' : true;

  // Giữ vị trí cuộn: ở cuối thì bám cuối, tải tin cũ thì giữ nguyên chỗ đang đọc.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (prevHeight.current && !stickBottom.current) el.scrollTop += el.scrollHeight - prevHeight.current;
    else if (stickBottom.current) el.scrollTop = el.scrollHeight;
    prevHeight.current = 0;
  }, [messages.length, pending.length]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (el.scrollTop < 60 && data?.olderCursor && !loadingOlder.current) {
      loadingOlder.current = true;
      prevHeight.current = el.scrollHeight;
      stickBottom.current = false;
      void loadOlder().finally(() => (loadingOlder.current = false));
    }
  }, [data?.olderCursor, loadOlder]);

  // Đánh dấu đã đọc tin mới nhất của người khác khi đang xem.
  const lastOther = [...messages].reverse().find((m) => m.sender.id !== me?.id);
  useEffect(() => {
    if (!lastOther || !me || lastRead.current === lastOther.id || document.visibilityState !== 'visible') return;
    lastRead.current = lastOther.id;
    markReadOnServer(id, lastOther.id);
    const t = setTimeout(() => void qc.invalidateQueries({ queryKey: conversationsKey }), 400);
    return () => clearTimeout(t);
  }, [lastOther, me, id, qc]);

  return (
    <section className="flex h-[calc(100dvh-12rem)] flex-col overflow-hidden rounded-lg border border-line bg-canvas lg:h-[calc(100dvh-4rem)]" aria-label="Khung tin nhắn">
      <header className="flex min-h-14 items-center gap-1 bg-brand px-2 text-surface">
        <Link href="/chat" aria-label="Quay lại danh sách" className="flex h-11 w-11 items-center justify-center lg:hidden">
          <ArrowLeft size={22} aria-hidden />
        </Link>
        <h1 className="truncate px-2 text-lg font-bold" data-testid="thread-title">{conv?.title ?? 'Hội thoại'}</h1>
      </header>
      <div ref={scroller} onScroll={onScroll} data-testid="message-list" className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
        {isLoading && <p className="text-muted">Đang tải...</p>}
        {error && <ErrorNote>{error instanceof ApiError ? error.message : 'Không tải được tin nhắn.'}</ErrorNote>}
        {data?.olderCursor && <p className="text-center text-sm text-muted">Kéo lên để xem tin cũ hơn</p>}
        {data && messages.length === 0 && pending.length === 0 && <p className="text-muted">Chưa có tin nhắn. Hãy gửi lời chào.</p>}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} mine={m.sender.id === me?.id} showSender={isGroup} replyTo={m.replyToId ? byId.get(m.replyToId) : undefined} onReply={setReplyTo} />
        ))}
        {pending.map((e) => (
          <div key={e.clientId} data-testid="pending-message" className="flex flex-col items-end">
            <div className="max-w-[85%] rounded-2xl border border-brand bg-brand px-3 py-2 break-words whitespace-pre-wrap text-surface opacity-80">
              {e.body}
              {e.attachmentIds.length > 0 && <p className="text-sm">[{e.attachmentIds.length} tệp đính kèm]</p>}
            </div>
            {e.status === 'pending' ? (
              <span className="px-1 text-sm text-muted">đang gửi… {formatTime(e.createdAt)}</span>
            ) : (
              <div className="flex flex-col items-end">
                <span className="px-1 text-sm text-ink">{e.error ?? 'Không gửi được.'}</span>
                <div className="flex">
                  <button type="button" onClick={() => retry(e.clientId)} className="min-h-11 px-3 font-bold text-brand underline">Thử lại</button>
                  <button type="button" onClick={() => discard(e.clientId)} className="min-h-11 px-3 text-ink underline">Xóa</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      <Composer conversationId={id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
    </section>
  );
}
