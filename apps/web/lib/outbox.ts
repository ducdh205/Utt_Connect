import { createStore, del, entries as idbEntries, set, type UseStore } from 'idb-keyval';
import { SOCKET_EVENTS, type MessageDto } from '@utt/shared';
import { getSocket, isOnline } from './socket';

export interface OutboxEntry {
  clientId: string;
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

/** Lỗi 4xx: gửi lại cũng vô ích, dừng và hỏi người dùng. Lỗi khác (INTERNAL, mạng, quá hạn ack) thì tự gửi lại. */
const PERMANENT = new Set(['UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'VALIDATION']);
const ACK_TIMEOUT_MS = 5000;
const backoff = (attempts: number) => Math.min(30_000, 1000 * 2 ** Math.min(attempts, 5));

let store: UseStore | null = null;
const getStore = () => (store ??= createStore('utt-connect', 'outbox'));

const items = new Map<string, OutboxEntry>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
const deliveredListeners = new Set<(m: MessageDto) => void>();
let snapshot: OutboxEntry[] = [];
let started = false;
let timer: ReturnType<typeof setTimeout> | null = null;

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
export const getServerSnapshot = (): OutboxEntry[] => [];
export function onDelivered(l: (m: MessageDto) => void): () => void {
  deliveredListeners.add(l);
  return () => deliveredListeners.delete(l);
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  const due = [...items.values()].filter((e) => e.status === 'pending').map((e) => e.nextAttemptAt);
  if (due.length === 0) return;
  timer = setTimeout(() => void flush(), Math.max(0, Math.min(...due) - Date.now()));
}

async function sendOne(e: OutboxEntry): Promise<boolean> {
  inflight.add(e.clientId);
  try {
    let ack: Ack;
    try {
      ack = (await getSocket()
        .timeout(ACK_TIMEOUT_MS)
        .emitWithAck(SOCKET_EVENTS.clientToServer.messageSend, {
          conversationId: e.conversationId,
          clientId: e.clientId,
          body: e.body,
          replyToId: e.replyToId,
          attachmentIds: e.attachmentIds,
        })) as Ack;
    } catch {
      return retryLater(e);
    }
    if (ack.ok) {
      items.delete(e.clientId);
      void del(e.clientId, getStore()).catch(() => undefined);
      emit();
      deliveredListeners.forEach((l) => l(ack.message));
      return true;
    }
    if (PERMANENT.has(ack.code)) {
      const failed: OutboxEntry = { ...e, status: 'failed', error: ack.message };
      items.set(e.clientId, failed);
      persist(failed);
      emit();
      return true;
    }
    return retryLater(e);
  } finally {
    inflight.delete(e.clientId);
  }
}

function retryLater(e: OutboxEntry): boolean {
  const next: OutboxEntry = { ...e, attempts: e.attempts + 1, nextAttemptAt: Date.now() + backoff(e.attempts) };
  items.set(e.clientId, next);
  persist(next);
  emit();
  return false;
}

/** Gửi tuần tự theo thứ tự tạo; gặp lỗi tạm thời thì dừng và hẹn lại, để tin đi đúng thứ tự. */
export async function flush(): Promise<void> {
  const socket = getSocket();
  if (!socket.connected || !isOnline()) return;
  for (const e of snapshot) {
    if (e.status !== 'pending' || e.nextAttemptAt > Date.now() || inflight.has(e.clientId)) continue;
    if (!(await sendOne(e))) break;
  }
  schedule();
}

/** Nạp hàng đợi từ IndexedDB và gửi lại mỗi khi nối. Gọi một lần khi ứng dụng khởi động. */
export async function startOutbox(): Promise<void> {
  if (started) return;
  started = true;
  try {
    for (const [, v] of await idbEntries<string, OutboxEntry>(getStore())) {
      if (!items.has(v.clientId)) items.set(v.clientId, { ...v, nextAttemptAt: 0 });
    }
  } catch {
    // IndexedDB không dùng được (chế độ riêng tư): chỉ giữ trong bộ nhớ.
  }
  emit();
  const socket = getSocket();
  socket.on('connect', () => {
    for (const e of items.values()) if (e.status === 'pending') items.set(e.clientId, { ...e, nextAttemptAt: 0 });
    void flush();
  });
  void flush();
}

export function enqueue(input: { conversationId: string; body: string; replyToId?: string | null; attachmentIds?: string[] }): OutboxEntry {
  const e: OutboxEntry = {
    clientId: crypto.randomUUID(),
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
