'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ConversationDto, MessageDto } from '@utt/shared';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { apiFetch, errorMessage } from '@/lib/api';
import { conversationsKey, markReadOnServer, useConversation, useConversations, useMe, usePinned } from '@/lib/chat';
import { getServerSnapshot, getSnapshot, subscribe } from '@/lib/outbox';
import { Composer } from './Composer';
import { ConversationAvatar } from './ConversationRow';
import { MessageBubble } from './MessageBubble';
import { PendingMessage } from './PendingMessage';
import { PinnedBar } from './PinnedBar';
import { ThreadHeader } from './ThreadHeader';
import { ThreadInfo } from './ThreadInfo';
import { threadLayout } from './thread-layout';

export function Thread({
  id,
  variant = 'page',
  minimized,
  onToggleMinimize,
  onClose,
}: {
  id: string;
  /** page: trang /chat/[id]; dock: cửa sổ chat nổi góc dưới phải. */
  variant?: 'page' | 'dock';
  minimized?: boolean;
  onToggleMinimize?: () => void;
  onClose?: () => void;
}) {
  const qc = useQueryClient();
  const { loadOlder, ...q } = useConversation(id);
  const { data, error, isLoading } = q;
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
  const dock = variant === 'dock';

  const conv: ConversationDto | undefined = conversations?.find((c) => c.id === id);
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const shape = useMemo(() => threadLayout(messages), [messages]);
  const delivered = useMemo(() => new Set(messages.map((m) => m.clientId)), [messages]);
  const pending = outbox.filter((e) => e.conversationId === id && !delivered.has(e.clientId));
  const isGroup = conv ? conv.type !== 'DIRECT' : true;
  const lastMineId = [...messages].reverse().find((m) => m.sender.id === me?.id)?.id;

  async function togglePin(m: MessageDto) {
    setPinError(null);
    try {
      await apiFetch(`/messages/${m.id}/pin`, { method: 'POST', body: JSON.stringify({ pinned: !m.pinnedAt }) });
    } catch (e) {
      setPinError(errorMessage(e, 'Không ghim được tin nhắn.'));
    }
  }

  // Giữ vị trí cuộn: ở cuối thì bám cuối, tải tin cũ thì giữ nguyên chỗ đang đọc.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (prevHeight.current && !stickBottom.current) el.scrollTop += el.scrollHeight - prevHeight.current;
    else if (stickBottom.current) el.scrollTop = el.scrollHeight;
    prevHeight.current = 0;
  }, [messages.length, pending.length, minimized]);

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

  // Đánh dấu đã đọc tin mới nhất của người khác khi đang xem (cửa sổ nổi thu nhỏ thì chưa tính là xem).
  const lastOther = [...messages].reverse().find((m) => m.sender.id !== me?.id);
  useEffect(() => {
    if (minimized || !lastOther || !me || lastRead.current === lastOther.id || document.visibilityState !== 'visible')
      return;
    lastRead.current = lastOther.id;
    markReadOnServer(id, lastOther.id);
    const t = setTimeout(() => void qc.invalidateQueries({ queryKey: conversationsKey }), 400);
    return () => clearTimeout(t);
  }, [lastOther, me, id, qc, minimized]);

  return (
    <section
      className={
        dock
          ? 'flex h-full flex-col overflow-hidden bg-surface'
          : 'fixed inset-x-0 top-0 bottom-0 z-10 pb-[env(safe-area-inset-bottom)] flex overflow-hidden bg-surface lg:relative lg:inset-auto lg:z-auto lg:h-full'
      }
      aria-label={dock ? `Chat với ${conv?.title ?? 'hội thoại'}` : 'Khung tin nhắn'}
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <ThreadHeader
          id={id}
          conv={conv}
          dock={dock}
          minimized={minimized}
          infoOpen={info}
          onToggleInfo={() => setInfo((v) => !v)}
          onToggleMinimize={onToggleMinimize}
          onClose={onClose}
        />
        {!minimized && (
          <>
            {pinned && pinned.length > 0 && (
              <PinnedBar
                pinned={pinned}
                open={pinsOpen}
                onToggle={() => setPinsOpen((v) => !v)}
                testId={dock ? undefined : 'pinned-bar'}
              />
            )}
            <div
              ref={scroller}
              onScroll={onScroll}
              data-testid={dock ? undefined : 'message-list'}
              className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-3"
            >
              {isLoading && <p className="text-muted">Đang tải...</p>}
              <LoadState
                q={q}
                label="Đang tải tin nhắn…"
                message="Không tải được tin nhắn."
                back={
                  !dock && (
                    <Link href="/chat" className="flex min-h-11 items-center font-semibold text-info hover:underline">
                      Về danh sách tin nhắn
                    </Link>
                  )
                }
              />
              {pinError && <ErrorNote>{pinError}</ErrorNote>}
              {data?.olderCursor && <p className="text-center text-sm text-muted">Kéo lên để xem tin cũ hơn</p>}
              {data && messages.length === 0 && pending.length === 0 && conv && (
                <div className="flex flex-col items-center gap-2 py-6 text-center">
                  <ConversationAvatar c={conv} size="lg" />
                  <p className="font-bold text-ink">{conv.title}</p>
                  <p className="text-muted">Chưa có tin nhắn. Hãy gửi lời chào.</p>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={m.id} className="flex flex-col">
                  {shape[i].stamp && (
                    <p className="py-2 text-center text-xs font-semibold text-muted">{shape[i].stamp}</p>
                  )}
                  <MessageBubble
                    message={m}
                    mine={m.sender.id === me?.id}
                    showSender={isGroup}
                    replyTo={m.replyToId ? byId.get(m.replyToId) : undefined}
                    onReply={setReplyTo}
                    canPin={conv?.canPin}
                    onTogglePin={togglePin}
                    inClass={!!conv?.sectionId}
                    group={shape[i].pos}
                    showStatus={m.id === lastMineId && pending.length === 0}
                  />
                </div>
              ))}
              {pending.map((e) => (
                <PendingMessage key={e.clientId} entry={e} />
              ))}
            </div>
            {conv?.readOnly ? (
              <p data-testid="readonly-note" className="border-t border-line bg-surface p-3 text-center text-ink">
                {conv.sectionStatus === 'ARCHIVED'
                  ? 'Lớp đã lưu trữ, chỉ đọc.'
                  : 'Chỉ giảng viên của lớp đăng được ở kênh này.'}
              </p>
            ) : (
              (data || !isDenied(error)) && (
                <Composer conversationId={id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} compact={dock} />
              )
            )}
          </>
        )}
      </div>
      {!dock && info && conv && <ThreadInfo conv={conv} />}
    </section>
  );
}
