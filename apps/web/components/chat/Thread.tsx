'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ConversationDto, MessageDto } from '@utt/shared';
import { ArrowLeft, Info, Maximize2, Minus, Pin, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ApiError, apiFetch } from '@/lib/api';
import { conversationsKey, markReadOnServer, useConversation, useConversations, useMe, usePinned } from '@/lib/chat';
import { discard, getServerSnapshot, getSnapshot, retry, subscribe } from '@/lib/outbox';
import { formatDayHeading, formatTime, vnDayKey } from '@/lib/time';
import { Composer } from './Composer';
import { ConversationAvatar } from './ConversationRow';
import { MessageBubble, type GroupPos } from './MessageBubble';

/** Tin cách nhau quá 5 phút thì tách cụm; quá 15 phút (hoặc sang ngày) thì chèn mốc thời gian. */
const GROUP_GAP = 5 * 60_000;
const STAMP_GAP = 15 * 60_000;

function layout(messages: MessageDto[]): { pos: GroupPos; stamp: string | null }[] {
  return messages.map((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const t = new Date(m.createdAt).getTime();
    const newDay = !prev || vnDayKey(prev.createdAt) !== vnDayKey(m.createdAt);
    const stampBefore = !prev || newDay || t - new Date(prev.createdAt).getTime() > STAMP_GAP;
    const joinsPrev = !!prev && !stampBefore && prev.sender.id === m.sender.id && t - new Date(prev.createdAt).getTime() <= GROUP_GAP && !m.pollId && !prev.pollId;
    const nextT = next ? new Date(next.createdAt).getTime() : 0;
    const nextStamp = !next || vnDayKey(next.createdAt) !== vnDayKey(m.createdAt) || nextT - t > STAMP_GAP;
    const joinsNext = !!next && !nextStamp && next.sender.id === m.sender.id && nextT - t <= GROUP_GAP && !m.pollId && !next.pollId;
    const pos: GroupPos = joinsPrev ? (joinsNext ? 'middle' : 'last') : joinsNext ? 'first' : 'single';
    return { pos, stamp: stampBefore ? (newDay ? `${formatDayHeading(m.createdAt)} lúc ${formatTime(m.createdAt)}` : formatTime(m.createdAt)) : null };
  });
}

function subtitle(conv: ConversationDto | undefined): string {
  if (!conv) return '';
  if (conv.type === 'DIRECT') return 'Trò chuyện riêng';
  return conv.type === 'ANNOUNCEMENT' ? 'Kênh thông báo của lớp' : 'Nhóm chat lớp học phần';
}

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
  const dock = variant === 'dock';

  const conv: ConversationDto | undefined = conversations?.find((c) => c.id === id);
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const shape = useMemo(() => layout(messages), [messages]);
  const delivered = useMemo(() => new Set(messages.map((m) => m.clientId)), [messages]);
  const pending = outbox.filter((e) => e.conversationId === id && !delivered.has(e.clientId));
  const isGroup = conv ? conv.type !== 'DIRECT' : true;
  const lastMineId = [...messages].reverse().find((m) => m.sender.id === me?.id)?.id;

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
    if (minimized || !lastOther || !me || lastRead.current === lastOther.id || document.visibilityState !== 'visible') return;
    lastRead.current = lastOther.id;
    markReadOnServer(id, lastOther.id);
    const t = setTimeout(() => void qc.invalidateQueries({ queryKey: conversationsKey }), 400);
    return () => clearTimeout(t);
  }, [lastOther, me, id, qc, minimized]);

  const iconBtn = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover';

  return (
    <section
      className={
        dock
          ? 'flex h-full flex-col overflow-hidden bg-surface'
          : 'fixed inset-x-0 top-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-10 flex overflow-hidden bg-surface lg:relative lg:inset-auto lg:z-auto lg:h-full'
      }
      aria-label={dock ? `Chat với ${conv?.title ?? 'hội thoại'}` : 'Khung tin nhắn'}
    >
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className={`relative flex shrink-0 items-center gap-1 border-b border-line bg-surface px-2 text-ink ${dock ? 'min-h-12' : 'min-h-16'}`}>
          {!dock && (
            <Link href="/chat" aria-label="Quay lại danh sách" className={`${iconBtn} lg:hidden`}>
              <ArrowLeft size={22} aria-hidden />
            </Link>
          )}
          {dock ? (
            <button type="button" onClick={onToggleMinimize} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-hover">
              {conv && <ConversationAvatar c={conv} size="sm" />}
              <span className="truncate font-bold">{conv?.title ?? 'Hội thoại'}</span>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2 p-1">
              {conv && <ConversationAvatar c={conv} size="md" />}
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold" data-testid="thread-title">
                  {conv?.title ?? 'Hội thoại'}
                </h1>
                <p className="truncate text-sm text-muted">{subtitle(conv)}</p>
              </div>
            </div>
          )}
          {dock ? (
            <>
              <Link href={`/chat/${id}`} aria-label="Mở trong Tin nhắn" className={iconBtn}>
                <Maximize2 size={18} aria-hidden />
              </Link>
              <button type="button" aria-label={minimized ? 'Mở rộng cửa sổ chat' : 'Thu nhỏ cửa sổ chat'} onClick={onToggleMinimize} className={iconBtn}>
                <Minus size={20} aria-hidden />
              </button>
              <button type="button" aria-label="Đóng cửa sổ chat" onClick={onClose} className={iconBtn}>
                <X size={20} aria-hidden />
              </button>
            </>
          ) : (
            <button type="button" aria-label="Thông tin hội thoại" aria-expanded={info} onClick={() => setInfo((v) => !v)} className={iconBtn}>
              <Info size={22} aria-hidden className={info ? 'fill-brand text-surface' : undefined} />
            </button>
          )}
        </header>
        {!minimized && (
          <>
            {pinned && pinned.length > 0 && (
              <div data-testid={dock ? undefined : 'pinned-bar'} className="flex shrink-0 flex-col border-b border-line bg-surface px-3 text-ink">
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
            <div ref={scroller} onScroll={onScroll} data-testid={dock ? undefined : 'message-list'} className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-3">
              {isLoading && <p className="text-muted">Đang tải...</p>}
              {error && <ErrorNote>{error instanceof ApiError ? error.message : 'Không tải được tin nhắn.'}</ErrorNote>}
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
                  {shape[i].stamp && <p className="py-2 text-center text-xs font-semibold text-muted">{shape[i].stamp}</p>}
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
                <div key={e.clientId} data-testid="pending-message" className="mt-1 flex flex-col items-end">
                  <div className="max-w-[85%] rounded-[18px] bg-brand px-3 py-2 break-words whitespace-pre-wrap text-surface opacity-70">
                    {e.body}
                    {e.attachmentIds.length > 0 && <p className="text-sm">[{e.attachmentIds.length} tệp đính kèm]</p>}
                  </div>
                  {e.status === 'pending' ? (
                    <span className="px-1 text-xs text-muted">đang gửi… {formatTime(e.createdAt)}</span>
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
              <Composer conversationId={id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} compact={dock} />
            )}
          </>
        )}
      </div>
      {!dock && info && conv && (
        <aside
          data-testid="thread-info"
          aria-label="Thông tin hội thoại"
          className="absolute inset-x-0 top-16 z-10 flex flex-col items-center gap-3 border-b border-line bg-surface p-4 text-ink shadow-md lg:static lg:w-[320px] lg:shrink-0 lg:border-b-0 lg:border-l lg:pt-8 lg:shadow-none"
        >
          <ConversationAvatar c={conv} size="lg" />
          <p className="text-center text-lg font-bold text-ink">{conv.title}</p>
          {conv.peer ? (
            <>
              <p className="text-center">Trò chuyện riêng với {conv.peer.name}.</p>
              <Link href={`/u/${conv.peer.id}`} className="flex min-h-11 w-full items-center justify-center rounded-lg bg-hover font-semibold text-ink">
                Xem trang cá nhân
              </Link>
              <SafetyMenu targetType="USER" targetId={conv.peer.id} noun="người dùng" block={{ userId: conv.peer.id, name: conv.peer.name }} />
            </>
          ) : (
            <>
              <p className="text-center">{conv.type === 'ANNOUNCEMENT' ? 'Kênh thông báo của lớp.' : 'Nhóm chat của lớp học phần.'}</p>
              {conv.sectionId && (
                <Link href={`/classes/${conv.sectionId}`} className="flex min-h-11 items-center text-lg text-info underline">
                  Xem thành viên và thông tin lớp
                </Link>
              )}
            </>
          )}
        </aside>
      )}
    </section>
  );
}
