'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PAGE_KIND_LABELS, type AttendanceDto, type EventDto, type Page, type PageDto } from '@utt/shared';
import { CalendarDays, MapPin, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { PostList } from '@/components/feed/PostList';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { LoadState } from '@/components/ui/LoadState';
import { CardSkeleton, RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { reloadPosts } from '@/lib/post-cache';
import { formatDateTime } from '@/lib/time';
import { PageDialog } from './PageDialog';

export function PageView({ id }: { id: string }) {
  const qc = useQueryClient();
  const path = `/pages/${encodeURIComponent(id)}`;
  const eventsKey = ['page-events', id];
  const postsKey = ['page-posts', id];
  const pageQ = useQuery({ queryKey: ['page', id], queryFn: () => apiFetch<PageDto>(path) });
  const eventsQ = useQuery({
    queryKey: eventsKey,
    queryFn: () => apiFetch<Page<EventDto>>(`${path}/events?limit=50`),
  });
  const page = pageQ.data;
  const [note, setNote] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'post' | 'event' | null>(null);

  async function toggle(ev: EventDto) {
    setNote(null);
    setBusyId(ev.id);
    try {
      const r = await apiFetch<AttendanceDto>(`/events/${ev.id}/attend`, { method: ev.attending ? 'DELETE' : 'POST' });
      qc.setQueryData<Page<EventDto>>(
        eventsKey,
        (old) => old && { ...old, items: old.items.map((x) => (x.id === ev.id ? { ...x, ...r } : x)) },
      );
    } catch (err) {
      setNote(errorMessage(err, 'Không cập nhật được tham gia.'));
    } finally {
      setBusyId(null);
    }
  }

  if (!page)
    return (
      <LoadState
        q={pageQ}
        label="Đang tải trang…"
        message="Không tải được trang này."
        back={
          <Link href="/" className="flex min-h-11 items-center font-semibold text-info hover:underline">
            Về bảng tin
          </Link>
        }
      >
        <CardSkeleton />
        <Card>
          <RowSkeleton rows={2} />
        </Card>
      </LoadState>
    );

  return (
    <section className="flex flex-col gap-4">
      <Card data-testid="page-head" className="overflow-hidden">
        <div aria-hidden className="h-24 bg-linear-to-br from-av1 to-av3 lg:h-36" />
        <div className="flex flex-wrap gap-x-3 px-4 pb-4">
          <Avatar name={page.name} id={page.id} size="xl" ring className="-mt-10" />
          <div className="min-w-0 flex-1 basis-40 pt-2">
            <h1 className="text-2xl font-bold break-words text-ink">{page.name}</h1>
            <p className="text-muted">{PAGE_KIND_LABELS[page.kind]} · Trang chính thức</p>
          </div>
        </div>
      </Card>
      {page.isAdmin && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setDialog('post')}>
            <Plus size={20} aria-hidden />
            Đăng bài cho trang
          </Button>
          <Button variant="outline" onClick={() => setDialog('event')}>
            <CalendarDays size={20} aria-hidden />
            Tạo sự kiện
          </Button>
        </div>
      )}
      {note && <ErrorNote>{note}</ErrorNote>}

      <h2 className="text-lg font-bold text-ink">Sự kiện</h2>
      <LoadState compact q={eventsQ} label="Đang tải sự kiện…" message="Không tải được sự kiện.">
        <CardSkeleton />
      </LoadState>
      {eventsQ.data?.items.length === 0 && <Card className="p-4 text-muted">Chưa có sự kiện nào.</Card>}
      <ul className="flex flex-col gap-2">
        {eventsQ.data?.items.map((ev) => (
          <Card as="li" key={ev.id} data-testid="event" className="flex flex-col gap-1 p-4">
            <p className="font-bold break-words">{ev.title}</p>
            <p className="flex items-center gap-2 text-sm">
              <CalendarDays size={18} aria-hidden className="shrink-0 text-brand" />
              <span>
                <span data-testid="event-time">{formatDateTime(ev.startsAt)}</span> (giờ Việt Nam)
              </span>
            </p>
            <p className="flex items-center gap-2 text-sm">
              <MapPin size={18} aria-hidden className="shrink-0 text-brand" />
              {ev.place}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                <span data-testid="attendee-count">{ev.attendeeCount}</span> người tham gia
              </p>
              <Button
                variant={ev.attending ? 'outline' : 'primary'}
                busy={busyId === ev.id}
                busyLabel=""
                disabled={!!busyId}
                aria-pressed={ev.attending}
                onClick={() => void toggle(ev)}
              >
                {ev.attending ? 'Bỏ tham gia' : 'Tham gia'}
              </Button>
            </div>
          </Card>
        ))}
      </ul>

      <h2 className="text-lg font-bold text-ink">Bài viết</h2>
      <PostList queryKey={postsKey} path={`${path}/posts`} emptyText="Chưa có bài viết nào." />
      <PageDialog
        kind="post"
        open={dialog === 'post'}
        pageId={id}
        onClose={() => setDialog(null)}
        onDone={() => {
          void reloadPosts(qc, postsKey);
          void qc.resetQueries({ queryKey: ['feed'] });
        }}
      />
      <PageDialog
        kind="event"
        open={dialog === 'event'}
        pageId={id}
        onClose={() => setDialog(null)}
        onDone={() => void qc.invalidateQueries({ queryKey: eventsKey })}
      />
    </section>
  );
}
