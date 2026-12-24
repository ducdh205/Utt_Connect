'use client';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { SOCKET_EVENTS, type AttachmentDto, type ConversationDto, type MessageDto } from '@utt/shared';
import { useCallback } from 'react';
import { apiFetch } from './api';
import { getSocket } from './socket';

interface ThreadData {
  /** Tăng dần theo (createdAt, id), không trùng id. */
  messages: MessageDto[];
  /** Con trỏ để tải tin cũ hơn; null khi đã hết. */
  olderCursor: string | null;
}

const PAGE = 30;
export const threadKey = (id: string) => ['thread', id] as const;
export const conversationsKey = ['conversations'] as const;
export const meKey = ['me'] as const;
/** Số hội thoại gần đây ở cột phải và ở nút "Đoạn chat". */
export const RECENT_CHATS = 12;

const compareMessages = (a: MessageDto, b: MessageDto) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Gộp theo id (khử trùng) rồi sắp theo (createdAt, id). */
function mergeMessages(current: MessageDto[], incoming: MessageDto[]): MessageDto[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort(compareMessages);
}

export function addToThread(qc: QueryClient, message: MessageDto) {
  qc.setQueryData<ThreadData>(threadKey(message.conversationId), (old) =>
    old ? { ...old, messages: mergeMessages(old.messages, [message]) } : old,
  );
}

/** Tin bị thu hồi hoặc bị kiểm duyệt ẩn: bỏ khỏi màn hình đang mở và khỏi thanh tin đã ghim. */
export function removeFromThread(qc: QueryClient, conversationId: string, messageId: string) {
  qc.setQueryData<ThreadData>(threadKey(conversationId), (old) =>
    old ? { ...old, messages: old.messages.filter((m) => m.id !== messageId) } : old,
  );
  qc.setQueryData<MessageDto[]>(pinnedKey(conversationId), (old) => old?.filter((m) => m.id !== messageId));
}

/**
 * Lấy lại những gì bị lỡ: tin mới (after=<tin cuối thật> rồi after=<nextCursor> tới khi null, gộp theo id), rồi bỏ tin đã
 * bị thu hồi hoặc bị ẩn, tức tin đang giữ mà trang mới nhất của máy chủ không còn.
 */
async function syncThread(qc: QueryClient, conversationId: string): Promise<void> {
  const held = qc.getQueryData<ThreadData>(threadKey(conversationId))?.messages ?? [];
  const get = (query: string) =>
    apiFetch<{ items: MessageDto[]; nextCursor: string | null }>(`/conversations/${conversationId}/messages?${query}`);
  let after = held.at(-1)?.id ?? null;
  if (!after) return;
  while (after) {
    const page = await get(`limit=${PAGE}&after=${encodeURIComponent(after)}`);
    qc.setQueryData<ThreadData>(threadKey(conversationId), (old) =>
      old ? { ...old, messages: mergeMessages(old.messages, page.items) } : old,
    );
    after = page.nextCursor;
  }
  const latest = await get('limit=100');
  const ids = new Set(latest.items.map((m) => m.id));
  const oldest = latest.nextCursor ? mergeMessages([], latest.items)[0] : null;
  const gone = held.filter((m) => !ids.has(m.id) && (!oldest || compareMessages(m, oldest) > 0));
  for (const m of gone) removeFromThread(qc, conversationId, m.id);
}

/** Tin của một hội thoại: TanStack Query cho lần tải đầu và tin cũ, socket cho tin mới, đồng bộ lại khi nối lại. */
export function useConversation(id: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: threadKey(id),
    queryFn: async (): Promise<ThreadData> => {
      const page = await apiFetch<{ items: MessageDto[]; nextCursor: string | null }>(
        `/conversations/${id}/messages?limit=${PAGE}`,
      );
      return { messages: mergeMessages([], page.items), olderCursor: page.nextCursor };
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const loadOlder = useCallback(async () => {
    const data = qc.getQueryData<ThreadData>(threadKey(id));
    if (!data) return;
    const known = new Set(data.messages.map((m) => m.id));
    const older: MessageDto[] = [];
    let cursor = data.olderCursor;
    // syncThread có thể đã kéo về cả tin trước con trỏ: gặp trang toàn tin đã có thì tải tiếp, ghi một lần khi xong.
    while (cursor && older.every((m) => known.has(m.id))) {
      const page: { items: MessageDto[]; nextCursor: string | null } = await apiFetch(
        `/conversations/${id}/messages?limit=${PAGE}&cursor=${encodeURIComponent(cursor)}`,
      );
      older.push(...page.items);
      cursor = page.nextCursor;
    }
    qc.setQueryData<ThreadData>(threadKey(id), (old) =>
      old ? { messages: mergeMessages(old.messages, older), olderCursor: cursor } : old,
    );
  }, [qc, id]);

  return { ...query, loadOlder };
}

export function useConversations() {
  return useQuery({
    queryKey: conversationsKey,
    queryFn: () => apiFetch<{ items: ConversationDto[] }>('/conversations?limit=100').then((r) => r.items),
    staleTime: 10_000,
  });
}

/** Số hội thoại có tin chưa đọc. */
export const useUnreadChats = () => useConversations().data?.filter((c) => c.unreadCount > 0).length ?? 0;

/** Báo đã đọc tới tin này; máy chủ ghi xong thì làm mới số chưa đọc. */
export function markReadOnServer(qc: QueryClient, conversationId: string, messageId: string) {
  getSocket().emit(
    SOCKET_EVENTS.clientToServer.messageRead,
    { conversationId, messageId },
    () => void qc.invalidateQueries({ queryKey: conversationsKey }),
  );
}

/** Tài khoản hiện tại (dùng chung một cache cho mọi nơi cần biết "tôi là ai"). */
interface Me {
  id: string;
  name: string;
  email: string;
  role: 'STUDENT' | 'LECTURER' | 'MODERATOR' | 'ADMIN';
  status: 'PENDING' | 'ACTIVE';
  bio: string | null;
  avatarUrl: string | null;
}

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: () => apiFetch<Me>('/me'), staleTime: Infinity });
}

/** Sau khi nối lại: lấy tin bị lỡ cho mọi hội thoại đã có trong cache, không chỉ hội thoại đang mở. */
export async function syncAllThreads(qc: QueryClient): Promise<void> {
  const ids = qc
    .getQueryCache()
    .findAll({ queryKey: ['thread'] })
    .map((q) => q.queryKey[1] as string);
  await Promise.all(ids.map((id) => syncThread(qc, id).catch(() => undefined)));
}

export const pollKey = (id: string) => ['poll', id] as const;
export const pinnedKey = (conversationId: string) => ['pinned', conversationId] as const;

/** Cập nhật một phần tin đang có trong cache (ví dụ pinnedAt khi nhận message:updated). */
export function patchInThread(qc: QueryClient, conversationId: string, messageId: string, patch: Partial<MessageDto>) {
  qc.setQueryData<ThreadData>(threadKey(conversationId), (old) =>
    old ? { ...old, messages: old.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m)) } : old,
  );
}

/** Các tin đang ghim của hội thoại. */
export function usePinned(conversationId: string) {
  return useQuery({
    queryKey: pinnedKey(conversationId),
    queryFn: () => apiFetch<{ items: MessageDto[] }>(`/conversations/${conversationId}/pinned`).then((r) => r.items),
    staleTime: 30_000,
  });
}

/** Phần đang soạn dở của một hội thoại. */
export interface Draft {
  text: string;
  files: AttachmentDto[];
  replyTo: MessageDto | null;
  /** Tệp chưa tải lên xong khi rời hội thoại: mở lại thì tải tiếp; bản ghi âm (`voice`) tải xong là gửi. */
  uploading: { file: File; voice: boolean } | null;
}
const EMPTY_DRAFT: Draft = { text: '', files: [], replyTo: null, uploading: null };
/** Chỉ trong bộ nhớ: đăng xuất hay hết phiên đều tải lại trang nên người sau không thấy. */
const drafts = new Map<string, Draft>();

export const getDraft = (conversationId: string): Draft => drafts.get(conversationId) ?? EMPTY_DRAFT;
export const saveDraft = (conversationId: string, draft: Partial<Draft>): void =>
  void drafts.set(conversationId, { ...getDraft(conversationId), ...draft });

/** Các câu chào đã điền sẵn. */
const suggested = new Set<string>();
/** Điền sẵn câu chào (bấm Liên hệ ở Chợ, Cộng đồng). Ô nhập đang có chữ người dùng tự gõ thì để nguyên. */
export function suggestDraft(conversationId: string, text: string): void {
  const typed = getDraft(conversationId).text;
  if (typed.trim() && !suggested.has(typed)) return;
  suggested.add(text);
  saveDraft(conversationId, { text });
}
