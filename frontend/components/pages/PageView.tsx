'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  PAGE_KIND_LABELS,
  isStaff,
  type AttendanceDto,
  type EventDto,
  type Page,
  type PageDto,
  type PostDto,
} from '@utt/shared';
import { CalendarDays, MapPin, Plus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PostCard } from '@/components/feed/PostCard';
import { Avatar } from '@/components/ui/Avatar';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { apiFetch, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/chat';
import { formatDateTime } from '@/lib/time';
import { PageDialog } from './PageDialog';

export function PageView({ id }: { id: string }) {
  const { data: me } = useMe();
  const [page, setPage] = useState<PageDto | null>(null);
  const [events, setEvents] = useState<EventDto[]>([]);
  const [posts, setPosts] = useState<PostDto[]>([]);
  const [postCursor, setPostCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'post' | 'event' | null>(null);
  const qc = useQueryClient();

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
      setError(errorMessage(err, 'Không tải được trang này.'));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function morePosts() {
    if (!postCursor) return;
    try {
      const po = await apiFetch<Page<PostDto>>(
        `/pages/${encodeURIComponent(id)}/posts?limit=20&cursor=${encodeURIComponent(postCursor)}`,
      );
      setPosts((cur) => [...cur, ...po.items]);
      setPostCursor(po.nextCursor);
    } catch (err) {
      setNote(errorMessage(err, 'Không tải thêm được bài viết.'));
    }
  }

  async function toggle(ev: EventDto) {
    setNote(null);
    try {
      const r = await apiFetch<AttendanceDto>(`/events/${ev.id}/attend`, { method: ev.attending ? 'DELETE' : 'POST' });
      setEvents((cur) => cur.map((x) => (x.id === ev.id ? { ...x, ...r } : x)));
    } catch (err) {
      setNote(errorMessage(err, 'Không cập nhật được tham gia.'));
    }
  }

  if (error)
    return (
      <div className="flex flex-col items-start gap-2">
        <ErrorNote>{error}</ErrorNote>
        <Link href="/" className="flex min-h-11 items-center font-semibold text-info hover:underline">
          Về bảng tin
        </Link>
      </div>
    );
  if (!page) return <p className="text-muted">Đang tải...</p>;

  return (
    <section className="flex flex-col gap-4">
      <header className="overflow-hidden rounded-2xl bg-surface">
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
          <button
            type="button"
            onClick={() => setDialog('post')}
            className="flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 font-bold text-on-accent"
          >
            <Plus size={20} aria-hidden />
            Đăng bài cho trang
          </button>
          <button
            type="button"
            onClick={() => setDialog('event')}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-line px-4 font-bold text-brand"
          >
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
          <li
            key={ev.id}
            data-testid="event"
            className="flex flex-col gap-1 rounded-2xl bg-surface p-4"
          >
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
                className={`min-h-11 rounded-lg px-4 font-bold ${ev.attending ? 'border border-brand text-brand' : 'bg-accent text-on-accent'}`}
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
          canDelete={!!me && (me.id === p.author.id || isStaff(me.role))}
          onDeleted={(pid) => setPosts((cur) => cur.filter((x) => x.id !== pid))}
        />
      ))}
      {postCursor && (
        <button type="button" onClick={() => void morePosts()} className="min-h-11 rounded-lg border border-line px-4">
          Xem thêm
        </button>
      )}
      <PageDialog
        kind="post"
        open={dialog === 'post'}
        pageId={id}
        onClose={() => setDialog(null)}
        onDone={() => {
          void load();
          void qc.resetQueries({ queryKey: ['feed'] });
        }}
      />
      <PageDialog
        kind="event"
        open={dialog === 'event'}
        pageId={id}
        onClose={() => setDialog(null)}
        onDone={() => void load()}
      />
    </section>
  );
}
