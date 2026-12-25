'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ConversationDto, MessageDto } from '@utt/shared';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BlockedLink } from '@/components/safety/BlockedLink';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { isDenied, LoadState } from '@/components/ui/LoadState';
import { BubbleSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useIsBlocked } from '@/lib/blocks';
import { getDraft, markReadOnServer, useConversation, useConversations, useMe, usePinned } from '@/lib/chat';
import { getServerSnapshot, getSnapshot, subscribe } from '@/lib/outbox';
import { Composer } from './Composer';
import { ConversationAvatar } from './ConversationRow';
import { MessageBubble } from './MessageBubble';
import { PendingMessage } from './PendingMessage';
import { PinnedBar } from './PinnedBar';
import { ThreadHeader } from './ThreadHeader';
import { ThreadInfo } from './ThreadInfo';
import { threadLayout } from './thread-layout';
import { useMessageMotion } from './useMessageMotion';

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
  const { data, error } = q;
  const { data: conversations } = useConversations();
  const { data: me } = useMe();
  const [info, setInfo] = useState(false);
  const outbox = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [replyTo, setReplyTo] = useState<MessageDto | null>(() => getDraft(id).replyTo);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const { data: pinned } = usePinned(id);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  /** Vị trí cuộn lần trước, để biết người dùng có cuộn lên không. */
  const lastTop = useRef(0);
  /** Khoảng cách tới đáy lần trước. */
  const lastEnd = useRef(0);
  const loadingOlder = useRef(false);
  /** Lúc bắt đầu tải tin cũ: con trỏ khi đó và chiều cao danh sách. */
  const older = useRef<{ cursor: string; height: number }>(null);
  const lastRead = useRef<string | null>(null);
  const dock = variant === 'dock';

  const conv: ConversationDto | undefined = conversations?.find((c) => c.id === id);
  const blocked = useIsBlocked(conv?.peer?.id);
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const delivered = useMemo(() => new Set(messages.map((m) => m.clientId)), [messages]);
  const pending = useMemo(
    () => outbox.filter((e) => e.conversationId === id && !delivered.has(e.clientId)),
    [outbox, id, delivered],
  );
  // Tin đã gửi và đang gửi nằm chung một danh sách theo clientId: gửi xong thì vẫn là dòng đó, hiệu ứng không đứt.
  const rows = useMemo(
    () => [
      ...messages.map((m) => ({ key: m.clientId, message: m, createdAt: m.createdAt, sender: m.sender, pollId: m.pollId })),
      ...pending.map((e) => ({ key: e.clientId, entry: e, createdAt: new Date(e.createdAt).toISOString(), sender: { id: e.userId } })),
    ],
    [messages, pending],
  );
  const shape = useMemo(() => threadLayout(rows), [rows]);
  const keys = useMemo(() => (data && !minimized ? rows.map((r) => r.key) : undefined), [data, minimized, rows]);
  const isGroup = conv ? conv.type !== 'DIRECT' : true;
  const lastMineId = [...messages].reverse().find((m) => m.sender.id === me?.id)?.id;

  const togglePin = useCallback(async (m: MessageDto) => {
    setPinError(null);
    try {
      await apiFetch(`/messages/${m.id}/pin`, { method: 'POST', body: JSON.stringify({ pinned: !m.pinnedAt }) });
    } catch (e) {
      setPinError(errorMessage(e, 'Không ghim được tin nhắn.'));
    }
  }, []);

  // Đo bằng chiều cao của danh sách, vì scrollHeight tính cả phần đang bị hiệu ứng đẩy xuống.
  const stickToEnd = useCallback(() => {
    const el = scroller.current;
    if (!stickBottom.current || !el || !list.current) return;
    el.scrollTop = list.current.offsetHeight - el.clientHeight;
    lastTop.current = el.scrollTop;
  }, []);

  // Giữ vị trí cuộn: ở cuối thì bám cuối, tải tin cũ thì giữ nguyên chỗ đang đọc.
  useLayoutEffect(() => {
    const height = list.current?.offsetHeight ?? 0;
    if (older.current && scroller.current && data?.olderCursor !== older.current.cursor) {
      scroller.current.scrollTop += height - older.current.height;
      older.current = null;
      return;
    }
    if (older.current) older.current.height = height;
    stickToEnd();
  }, [messages.length, pending.length, minimized, stickToEnd, data?.olderCursor]);

  // Mở lại cửa sổ nổi khi đang đọc phía trên: khung cuộn được dựng mới nên phải trả về chỗ đang đọc.
  useLayoutEffect(() => {
    if (!minimized && !stickBottom.current && scroller.current) scroller.current.scrollTop = lastTop.current;
  }, [minimized]);

  // Ảnh tải xong, ô nhập cao lên, khung đổi cỡ: đang ở cuối thì vẫn ở cuối.
  useEffect(() => {
    const ro = new ResizeObserver(stickToEnd);
    for (const el of [scroller.current, list.current]) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [minimized, stickToEnd]);

  useMessageMotion({ scroller, list, composer, keys, stick: stickBottom });

  const onScroll = useCallback(() => {
    const el = scroller.current;
    const height = list.current?.offsetHeight;
    if (!el || !height) return;
    // Cuộn lên dù chỉ vài px là thôi bám, về lại sát đáy thì bám tiếp. Ảnh vừa về làm danh sách cao lên, trình duyệt tự
    // dời chỗ cuộn theo nhưng khoảng cách tới đáy không ngắn đi, nên không tính là về đáy.
    const end = height - el.scrollTop - el.clientHeight;
    if (end <= 1 || (end < 80 && end < lastEnd.current - 1)) stickBottom.current = true;
    else if (el.scrollTop < lastTop.current) stickBottom.current = false;
    lastTop.current = el.scrollTop;
    lastEnd.current = end;
    if (el.scrollTop < 60 && data?.olderCursor && !loadingOlder.current) {
      loadingOlder.current = true;
      older.current = { cursor: data.olderCursor, height };
      stickBottom.current = false;
      void loadOlder()
        // Tải hỏng: kéo lên lần nữa thì tải lại.
        .catch(() => undefined)
        .finally(() => (loadingOlder.current = false));
    }
  }, [data?.olderCursor, loadOlder]);

  // Đánh dấu đã đọc tin mới nhất của người khác khi đang xem (cửa sổ nổi thu nhỏ thì chưa tính là xem).
  const lastOther = [...messages].reverse().find((m) => m.sender.id !== me?.id);
  useEffect(() => {
    if (minimized || !lastOther || !me || lastRead.current === lastOther.id || document.visibilityState !== 'visible')
      return;
    lastRead.current = lastOther.id;
    markReadOnServer(qc, id, lastOther.id);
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
              className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
            >
              <div ref={list} className={`flex min-h-full flex-col justify-end gap-0.5 p-3 ${dock ? '' : 'lg:px-6 lg:py-5'}`}>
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
                >
                  <BubbleSkeleton />
                </LoadState>
                {data?.olderCursor && <p className="text-center text-sm text-muted">Kéo lên để xem tin cũ hơn</p>}
                {data && rows.length === 0 && conv && (
                  <div className="my-auto flex flex-col items-center gap-2 py-6 text-center">
                    <ConversationAvatar c={conv} size="lg" />
                    <p className="font-bold text-ink">{conv.title}</p>
                    <p className="text-muted">Chưa có tin nhắn. Hãy gửi lời chào.</p>
                  </div>
                )}
                {rows.map((r, i) => (
                  <div key={r.key} data-mine={r.sender.id === me?.id || undefined} className="flex flex-col">
                    {shape[i].stamp && (
                      <p className="py-2 text-center text-[0.8125rem] font-semibold text-muted">{shape[i].stamp}</p>
                    )}
                    {'entry' in r ? (
                      <PendingMessage entry={r.entry} group={shape[i].pos} />
                    ) : (
                      <MessageBubble
                        message={r.message}
                        mine={r.sender.id === me?.id}
                        showSender={isGroup}
                        replyTo={r.message.replyToId ? byId.get(r.message.replyToId) : undefined}
                        onReply={conv?.readOnly || blocked ? undefined : setReplyTo}
                        canEdit={!blocked}
                        canPin={conv?.canPin}
                        onTogglePin={togglePin}
                        inClass={!!conv?.sectionId}
                        group={shape[i].pos}
                        showStatus={r.message.id === lastMineId && pending.length === 0}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            {pinError && (
              <div className="px-3 pb-2">
                <ErrorNote>{pinError}</ErrorNote>
              </div>
            )}
            {conv?.readOnly ? (
              <p data-testid="readonly-note" className="border-t border-line bg-surface p-3 text-center text-ink">
                {conv.sectionStatus === 'ARCHIVED'
                  ? 'Lớp đã lưu trữ, chỉ đọc.'
                  : 'Chỉ giảng viên của lớp đăng được ở kênh này.'}
              </p>
            ) : blocked ? (
              <div data-testid="blocked-note" className="border-t border-line bg-surface p-3 text-center text-ink">
                <p>Bạn đã chặn người này. Muốn nhắn tiếp thì bỏ chặn.</p>
                <BlockedLink />
              </div>
            ) : (
              (data || !isDenied(error)) && (
                <div ref={composer}>
                  <Composer
                    conversationId={id}
                    // Tin đang trả lời bị thu hồi hoặc bị ẩn thì bỏ, không giữ chữ của nó.
                    replyTo={!data || (replyTo && byId.has(replyTo.id)) ? replyTo : null}
                    onClearReply={() => setReplyTo(null)}
                    // Đang đọc phía trên mà gửi thì về cuối, để thấy tin vừa gửi.
                    onSend={() => (stickBottom.current = true)}
                    compact={dock}
                  />
                </div>
              )
            )}
          </>
        )}
      </div>
      {!dock && info && conv && <ThreadInfo conv={conv} />}
    </section>
  );
}
