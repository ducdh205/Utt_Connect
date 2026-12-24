import { clear, createStore, del, entries as idbEntries, set, type UseStore } from 'idb-keyval';
import { SOCKET_EVENTS, type MessageDto } from '@utt/shared';
import { onSessionExpired } from './api';
import { getSocket, isOnline } from './socket';

export interface OutboxEntry {
  clientId: string;
  /** Chủ của tin: chỉ gửi khi đang đăng nhập đúng người này (máy dùng chung). */
  userId: string;
  conversationId: string;
  body: string;
  replyToId: string | null;
  attachmentIds: string[];
  createdAt: number;
  status: 'pending' | 'failed';
  attempts: number;
  nextAttemptAt: number;
  error?: string;
}

type Ack = { ok: true; message: MessageDto } | { ok: false; code: string; message: string };

/** Lỗi tạm thời thì tự gửi lại; mọi mã lỗi khác (4xx) là vĩnh viễn: dừng và hỏi người dùng. */
const TRANSIENT = new Set(['INTERNAL', 'SERVICE_UNAVAILABLE', 'RATE_LIMITED']);
const ACK_TIMEOUT_MS = 5000;
const backoff = (attempts: number) => Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5));

let store: UseStore | null = null;
const getStore = () => (store ??= createStore('utt-connect', 'outbox'));

const items = new Map<string, OutboxEntry>();
const listeners = new Set<() => void>();
const deliveredListeners = new Set<(m: MessageDto) => void>();
let snapshot: OutboxEntry[] = [];
let currentUserId: string | null = null;
let onConnect: (() => void) | null = null;
let boundSocket: ReturnType<typeof getSocket> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;
let flushAgain = false;

function emit() {
  snapshot = [...items.values()].sort((a, b) => a.createdAt - b.createdAt);
  listeners.forEach((l) => l());
}
const persist = (e: OutboxEntry) => void set(e.clientId, e, getStore()).catch(() => undefined);

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
export const getSnapshot = () => snapshot;
const EMPTY: OutboxEntry[] = [];
/** Phải trả về cùng một mảng mỗi lần, nếu không React báo vòng lặp vô hạn (đó là "1 Issue" của Next dev overlay). */
export const getServerSnapshot = (): OutboxEntry[] => EMPTY;
export function onDelivered(l: (m: MessageDto) => void): () => void {
  deliveredListeners.add(l);
  return () => deliveredListeners.delete(l);
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  // Chỉ tính tin đầu của mỗi hội thoại, các tin sau phải đợi nó.
  const due = new Map<string, number>();
  for (const e of snapshot)
    if (e.status === 'pending' && !due.has(e.conversationId)) due.set(e.conversationId, e.nextAttemptAt);
  if (due.size === 0) return;
  timer = setTimeout(() => void flush(), Math.max(0, Math.min(...due.values()) - Date.now()));
}

async function sendOne(e: OutboxEntry): Promise<boolean> {
  let ack: Ack;
  try {
    ack = (await getSocket().timeout(ACK_TIMEOUT_MS).emitWithAck(SOCKET_EVENTS.clientToServer.messageSend, {
      conversationId: e.conversationId,
      clientId: e.clientId,
      body: e.body,
      replyToId: e.replyToId,
      attachmentIds: e.attachmentIds,
    })) as Ack;
  } catch {
    return retryLater(e);
  }
  if (!items.has(e.clientId)) return true; // đã bị xóa (đăng xuất) trong lúc chờ ack
  if (ack.ok) {
    items.delete(e.clientId);
    void del(e.clientId, getStore()).catch(() => undefined);
    emit();
    deliveredListeners.forEach((l) => l(ack.message));
    return true;
  }
  if (!TRANSIENT.has(ack.code)) {
    const failed: OutboxEntry = { ...e, status: 'failed', error: ack.message };
    items.set(e.clientId, failed);
    persist(failed);
    emit();
    return true;
  }
  return retryLater(e);
}

function retryLater(e: OutboxEntry): boolean {
  if (!items.has(e.clientId)) return true;
  const next: OutboxEntry = { ...e, attempts: e.attempts + 1, nextAttemptAt: Date.now() + backoff(e.attempts) };
  items.set(e.clientId, next);
  persist(next);
  emit();
  return false;
}

async function run(): Promise<void> {
  const socket = getSocket();
  if (!socket.connected || !isOnline() || !currentUserId) return;
  /** Hội thoại có tin chưa đi được vì lỗi tạm thời: tin sau đợi để đúng thứ tự. */
  const waiting = new Set<string>();
  for (const e of snapshot) {
    if (e.userId !== currentUserId || e.status !== 'pending' || waiting.has(e.conversationId)) continue;
    if (e.nextAttemptAt > Date.now() || !(await sendOne(e))) waiting.add(e.conversationId);
  }
  schedule();
}

/** Một lượt gửi tại một thời điểm (single-flight), tin đi theo thứ tự tạo. Gọi chồng thì chạy lại một lượt sau khi xong. */
function flush(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = run().finally(() => {
    flushing = null;
    if (flushAgain) {
      flushAgain = false;
      void flush();
    }
  });
  return flushing;
}

/** Nạp hàng đợi của người dùng này từ IndexedDB (tin của người khác trên máy dùng chung không đụng tới) và gửi lại mỗi khi nối. */
export async function startOutbox(userId: string): Promise<void> {
  if (currentUserId === userId) return;
  stopOutbox();
  currentUserId = userId;
  try {
    for (const [, v] of await idbEntries<string, OutboxEntry>(getStore())) {
      if (v.userId === userId && !items.has(v.clientId)) items.set(v.clientId, { ...v, nextAttemptAt: 0 });
    }
  } catch {
    // IndexedDB không dùng được (chế độ riêng tư): chỉ giữ trong bộ nhớ.
  }
  if (currentUserId !== userId) return; // đã đăng xuất trong lúc nạp
  emit();
  const socket = getSocket();
  boundSocket = socket;
  onConnect = () => {
    for (const e of items.values()) if (e.status === 'pending') items.set(e.clientId, { ...e, nextAttemptAt: 0 });
    void flush();
  };
  socket.on('connect', onConnect);
  void flush();
}

/** Dừng và bỏ hàng đợi trong bộ nhớ (không xóa IndexedDB). */
export function stopOutbox() {
  if (onConnect) boundSocket?.off('connect', onConnect);
  onConnect = null;
  boundSocket = null;
  if (timer) clearTimeout(timer);
  timer = null;
  currentUserId = null;
  items.clear();
  emit();
}

// Phiên mất: chỉ bỏ con trỏ người dùng và hàng đợi trong bộ nhớ; tin chưa gửi vẫn nằm trong IndexedDB, đăng nhập lại sẽ gửi tiếp.
onSessionExpired(() => stopOutbox());

/** Đăng xuất: bỏ cả bộ nhớ lẫn IndexedDB để người dùng sau trên máy không gửi nhầm tin cũ. */
export async function clearOutbox(): Promise<void> {
  stopOutbox();
  try {
    await clear(getStore());
  } catch {
    // bỏ qua
  }
}

export function enqueue(input: {
  userId: string;
  conversationId: string;
  body: string;
  replyToId?: string | null;
  attachmentIds?: string[];
}): OutboxEntry {
  const e: OutboxEntry = {
    clientId: crypto.randomUUID(),
    userId: input.userId,
    conversationId: input.conversationId,
    body: input.body,
    replyToId: input.replyToId ?? null,
    attachmentIds: input.attachmentIds ?? [],
    createdAt: Date.now(),
    status: 'pending',
    attempts: 0,
    nextAttemptAt: 0,
  };
  items.set(e.clientId, e);
  persist(e);
  emit();
  void flush();
  return e;
}

/** "Thử lại" cho tin đã dừng vì lỗi. */
export function retry(clientId: string) {
  const e = items.get(clientId);
  if (!e) return;
  const next: OutboxEntry = { ...e, status: 'pending', error: undefined, attempts: 0, nextAttemptAt: 0 };
  items.set(clientId, next);
  persist(next);
  emit();
  void flush();
}

/** "Xóa" tin không gửi được. */
export function discard(clientId: string) {
  items.delete(clientId);
  void del(clientId, getStore()).catch(() => undefined);
  emit();
}
