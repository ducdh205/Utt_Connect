'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ConversationDto, MessageDto } from '@utt/shared';
import { ArrowLeft, Info, Pin, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { conversationsKey, markReadOnServer, useConversation, useConversations, useMe, usePinned } from '@/lib/chat';
import { discard, getServerSnapshot, getSnapshot, retry, subscribe } from '@/lib/outbox';
import { formatTime } from '@/lib/time';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';

export function Thread({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data, error, isLoading, loadOlder } = useConversation(id);
  const { data: conversations } = useConversations();
  const { data: me } = useMe();
  const [info, setInfo] = useState(false);
  const outbox = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const { data: pinned } = usePinned(id);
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

  async function togglePin(m: MessageDto) {
    setPinError(null);
    try {
      await apiFetch(`/messages/${m.id}/pin`, { method: 'POST', body: JSON.stringify({ pinned: !m.pinnedAt }) });
    } catch (e) {
      setPinError(e instanceof ApiError ? e.message : 'Không ghim được tin nhắn.');
    }
  }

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
    <section
      className="fixed inset-x-0 top-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-10 flex flex-col overflow-hidden bg-canvas lg:relative lg:inset-auto lg:z-auto lg:h-[calc(100dvh-4rem)] lg:rounded-lg lg:border lg:border-line"
      aria-label="Khung tin nhắn"
    >
      <header className="relative flex min-h-14 shrink-0 items-center gap-1 bg-brand px-2 text-surface">
        <Link href="/chat" aria-label="Quay lại danh sách" className="flex h-11 w-11 items-center justify-center lg:hidden">
          <ArrowLeft size={22} aria-hidden />
        </Link>
        <h1 className="min-w-0 flex-1 truncate px-2 text-lg font-bold" data-testid="thread-title">{conv?.title ?? 'Hội thoại'}</h1>
        <button type="button" aria-label="Thông tin hội thoại" aria-expanded={info} onClick={() => setInfo((v) => !v)} className="flex h-11 w-11 items-center justify-center">
          {info ? <X size={22} aria-hidden /> : <Info size={22} aria-hidden />}
        </button>
        {info && conv && (
          <div data-testid="thread-info" className="absolute inset-x-0 top-full z-10 flex flex-col gap-2 border-b border-line bg-surface p-4 text-ink">
            <p className="font-bold text-brand">{conv.title}</p>
            {conv.peer ? (
              <p>Trò chuyện riêng với {conv.peer.name}.</p>
            ) : (
              <>
                <p>{conv.type === 'ANNOUNCEMENT' ? 'Kênh thông báo của lớp.' : 'Nhóm chat của lớp học phần.'}</p>
                {conv.sectionId && (
                  <Link href={`/classes/${conv.sectionId}`} className="flex min-h-11 items-center text-lg text-info underline">
                    Xem thành viên và thông tin lớp
                  </Link>
                )}
              </>
            )}
          </div>
        )}
      </header>
      {pinned && pinned.length > 0 && (
        <div data-testid="pinned-bar" className="flex shrink-0 flex-col border-b border-line bg-surface px-3 text-ink">
          <button type="button" aria-expanded={pinsOpen} onClick={() => setPinsOpen((v) => !v)} className="flex min-h-11 items-center gap-2 text-left">
            <Pin size={18} aria-hidden className="shrink-0 text-brand" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-semibold text-brand">Tin đã ghim{pinned.length > 1 ? ` (${pinned.length})` : ''}: </span>
              {pinned[0].body || '[Tệp đính kèm]'}
            </span>
          </button>
          {pinsOpen && (
            <ul className="flex flex-col gap-1 pb-2">
              {pinned.map((m) => (
                <li key={m.id} className="break-words">
                  <span className="text-sm text-muted">{m.sender.name}: </span>
                  {m.body || '[Tệp đính kèm]'}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div ref={scroller} onScroll={onScroll} data-testid="message-list" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {isLoading && <p className="text-muted">Đang tải...</p>}
        {error && <ErrorNote>{error instanceof ApiError ? error.message : 'Không tải được tin nhắn.'}</ErrorNote>}
        {pinError && <ErrorNote>{pinError}</ErrorNote>}
        {data?.olderCursor && <p className="text-center text-sm text-muted">Kéo lên để xem tin cũ hơn</p>}
        {data && messages.length === 0 && pending.length === 0 && <p className="text-muted">Chưa có tin nhắn. Hãy gửi lời chào.</p>}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} mine={m.sender.id === me?.id} showSender={isGroup} replyTo={m.replyToId ? byId.get(m.replyToId) : undefined} onReply={setReplyTo} canPin={conv?.canPin} onTogglePin={togglePin} inClass={!!conv?.sectionId} />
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
      {conv?.readOnly ? (
        <p data-testid="readonly-note" className="border-t border-line bg-surface p-3 text-center text-ink">
          {conv.sectionStatus === 'ARCHIVED' ? 'Lớp đã lưu trữ, chỉ đọc.' : 'Chỉ giảng viên của lớp đăng được ở kênh này.'}
        </p>
      ) : (
        <Composer conversationId={id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
      )}
    </section>
  );
}
