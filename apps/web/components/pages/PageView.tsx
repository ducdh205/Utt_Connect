'use client';

import { PAGE_KIND_LABELS, TOPICS, TOPIC_LABELS, type AttendanceDto, type EventDto, type Page, type PageDto, type PostDto, type Topic } from '@utt/shared';
import { CalendarDays, MapPin, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PostCard } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { ApiError, apiFetch } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatDateTime } from '@/lib/time';

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

export function PageView({ id }: { id: string }) {
  const { data: me } = useMe();
  const [page, setPage] = useState<PageDto | null>(null);
  const [events, setEvents] = useState<EventDto[]>([]);
  const [posts, setPosts] = useState<PostDto[]>([]);
  const [postCursor, setPostCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'post' | 'event' | null>(null);

  const load = useCallback(async () => {
    try {
      const [p, e, po] = await Promise.all([
        apiFetch<PageDto>(`/pages/${encodeURIComponent(id)}`),
        apiFetch<Page<EventDto>>(`/pages/${encodeURIComponent(id)}/events?limit=50`),
        apiFetch<Page<PostDto>>(`/pages/${encodeURIComponent(id)}/posts?limit=20`),
      ]);
      setPage(p);
      setEvents(e.items);
      setPosts(po.items);
      setPostCursor(po.nextCursor);
    } catch (err) {
      setError(msg(err, 'Không tải được trang này.'));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function morePosts() {
    if (!postCursor) return;
    try {
      const po = await apiFetch<Page<PostDto>>(`/pages/${encodeURIComponent(id)}/posts?limit=20&cursor=${encodeURIComponent(postCursor)}`);
      setPosts((cur) => [...cur, ...po.items]);
      setPostCursor(po.nextCursor);
    } catch (err) {
      setNote(msg(err, 'Không tải thêm được bài viết.'));
    }
  }

  async function toggle(ev: EventDto) {
    setNote(null);
    try {
      const r = await apiFetch<AttendanceDto>(`/events/${ev.id}/attend`, { method: ev.attending ? 'DELETE' : 'POST' });
      setEvents((cur) => cur.map((x) => (x.id === ev.id ? { ...x, ...r } : x)));
    } catch (err) {
      setNote(msg(err, 'Không cập nhật được tham gia.'));
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!page) return <p className="text-muted">Đang tải...</p>;

  return (
    <section className="flex flex-col gap-4">
      <header className="overflow-hidden rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
        <div aria-hidden className="h-24 bg-linear-to-br from-brand to-av3 lg:h-36" />
        <div className="flex items-end gap-3 px-4 pb-4">
          <Avatar name={page.name} id={page.id} size="xl" ring className="-mt-10" />
          <div className="min-w-0 pb-1">
            <h1 className="text-2xl font-bold text-ink">{page.name}</h1>
            <p className="text-muted">{PAGE_KIND_LABELS[page.kind]} · Trang chính thức</p>
          </div>
        </div>
      </header>
      {page.isAdmin && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDialog('post')} className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-brand">
            <Plus size={20} aria-hidden />
            Đăng bài cho trang
          </button>
          <button type="button" onClick={() => setDialog('event')} className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 font-bold text-brand">
            <CalendarDays size={20} aria-hidden />
            Tạo sự kiện
          </button>
        </div>
      )}
      {note && <ErrorNote>{note}</ErrorNote>}

      <h2 className="text-lg font-bold text-brand">Sự kiện</h2>
      {events.length === 0 && <p className="text-muted">Chưa có sự kiện nào.</p>}
      <ul className="flex flex-col gap-2">
        {events.map((ev) => (
          <li key={ev.id} data-testid="event" className="flex flex-col gap-1 rounded-lg bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.12)] p-4">
            <p className="font-bold break-words">{ev.title}</p>
            <p className="flex items-center gap-2 text-sm">
              <CalendarDays size={18} aria-hidden className="text-brand" />
              <span data-testid="event-time">{formatDateTime(ev.startsAt)}</span> (giờ Việt Nam)
            </p>
            <p className="flex items-center gap-2 text-sm">
              <MapPin size={18} aria-hidden className="text-brand" />
              {ev.place}
            </p>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted">
                <span data-testid="attendee-count">{ev.attendeeCount}</span> người tham gia
              </p>
              <button
                type="button"
                aria-pressed={ev.attending}
                onClick={() => void toggle(ev)}
                className={`min-h-11 rounded-lg px-4 font-bold ${ev.attending ? 'border border-brand text-brand' : 'bg-accent text-brand'}`}
              >
                {ev.attending ? 'Bỏ tham gia' : 'Tham gia'}
              </button>
            </div>
          </li>
        ))}
      </ul>

      <h2 className="text-lg font-bold text-brand">Bài viết</h2>
      {posts.length === 0 && <p className="text-muted">Chưa có bài viết nào.</p>}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          viewerId={me?.id}
          canDelete={!!me && (me.id === p.author.id || me.role === 'MODERATOR' || me.role === 'ADMIN')}
          onDeleted={(pid) => setPosts((cur) => cur.filter((x) => x.id !== pid))}
          onError={setNote}
        />
      ))}
      {postCursor && (
        <button type="button" onClick={() => void morePosts()} className="min-h-11 rounded-lg border border-line px-4">
          Xem thêm
        </button>
      )}
      <PageDialog kind="post" open={dialog === 'post'} pageId={id} onClose={() => setDialog(null)} onDone={() => void load()} />
      <PageDialog kind="event" open={dialog === 'event'} pageId={id} onClose={() => setDialog(null)} onDone={() => void load()} />
    </section>
  );
}

/** Hộp thoại cho quản trị trang: đăng bài hoặc tạo sự kiện. Giờ nhập là giờ Việt Nam (UTC+7). */
function PageDialog({ kind, open, pageId, onClose, onDone }: { kind: 'post' | 'event'; open: boolean; pageId: string; onClose: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [topic, setTopic] = useState<Topic>('EVENT');
  const [body, setBody] = useState('');
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (kind === 'post') {
        await apiFetch(`/pages/${pageId}/posts`, { method: 'POST', body: JSON.stringify({ topic, body }) });
        setBody('');
      } else {
        await apiFetch(`/pages/${pageId}/events`, { method: 'POST', body: JSON.stringify({ title, place, startsAt: new Date(`${startsAt}:00+07:00`).toISOString() }) });
        setTitle('');
        setPlace('');
        setStartsAt('');
      }
      onDone();
      ref.current?.close();
    } catch (err) {
      setError(msg(err, 'Không thực hiện được.'));
    } finally {
      setBusy(false);
    }
  }

  const label = kind === 'post' ? 'Đăng bài cho trang' : 'Tạo sự kiện';
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-surface p-4 text-ink backdrop:bg-ink/50">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <p className="text-lg font-bold text-brand">{label}</p>
        {kind === 'post' ? (
          <>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Chủ đề</span>
              <select value={topic} onChange={(e) => setTopic(e.target.value as Topic)} className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base">
                {TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {TOPIC_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Nội dung</span>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} required className="rounded-lg border border-line bg-surface px-3 py-2 text-base" />
            </label>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Tên sự kiện</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Địa điểm</span>
              <input value={place} onChange={(e) => setPlace(e.target.value)} required className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-bold">Thời gian bắt đầu (giờ Việt Nam)</span>
              <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base" />
            </label>
          </>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className="min-h-11 rounded-lg border border-line px-4">
            Hủy
          </button>
          <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-accent px-6 font-bold text-brand disabled:opacity-50">
            {kind === 'post' ? 'Đăng' : 'Tạo'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
