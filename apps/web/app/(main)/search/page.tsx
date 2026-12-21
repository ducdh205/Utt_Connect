'use client';

import { useQuery } from '@tanstack/react-query';
import { isStaff, type ListingDto, type MessageDto, type Page, type PersonDto, type PostDto } from '@utt/shared';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PostCard } from '@/components/feed/PostCard';
import { ListingCard } from '@/components/market/ListingCard';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useConversations, useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

const TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'people', label: 'Mọi người' },
  { id: 'posts', label: 'Bài viết' },
  { id: 'market', label: 'Chợ' },
  { id: 'messages', label: 'Tin nhắn' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** Số kết quả mỗi loại ở tab "Tất cả". */
const PREVIEW = 3;
const ROLE_SHORT: Record<string, string | null> = { LECTURER: 'Giảng viên', STUDENT: 'Sinh viên', MODERATOR: null, ADMIN: null };

const enc = encodeURIComponent;

function useDebounced(value: string, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'all') as Tab;
  // Tìm lại khi gõ ở ô tìm kiếm trên thanh trên trong lúc đang ở trang này.
  useEffect(() => {
    const v = params.get('q');
    if (v !== null) setQ(v);
  }, [params]);
  const term = useDebounced(q.trim());

  const go = (next: { q?: string; tab?: Tab }) => {
    const nq = next.q ?? q.trim();
    const nt = next.tab ?? tab;
    router.replace(`/search?q=${enc(nq)}${nt === 'all' ? '' : `&tab=${nt}`}`, { scroll: false });
  };

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold text-brand">Tìm kiếm</h1>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go({});
        }}
      >
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 shadow-[0_1px_2px_rgb(0_0_0/0.12)]">
          <Search size={18} aria-hidden className="text-muted" />
          <input
            type="search"
            aria-label="Tìm người, bài viết, tin bán, tin nhắn"
            placeholder="Tìm người, bài viết, tin bán, tin nhắn…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            className="min-h-11 flex-1 bg-transparent text-base text-ink focus:outline-none"
          />
        </label>
      </form>
      <div role="tablist" aria-label="Loại kết quả" className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => go({ tab: t.id })}
            className={`min-h-9 shrink-0 rounded-full px-4 font-semibold ${tab === t.id ? 'bg-brand-soft text-brand' : 'bg-surface text-ink hover:bg-hover'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {!term ? (
        <p className="text-muted">Gõ tên bạn bè, mã sinh viên, nội dung bài viết, món đồ cần mua hoặc câu trong tin nhắn. Không cần gõ dấu.</p>
      ) : (
        <Results term={term} tab={tab} onMore={(t) => go({ tab: t })} />
      )}
    </section>
  );
}

function Results({ term, tab, onMore }: { term: string; tab: Tab; onMore: (t: Tab) => void }) {
  const all = tab === 'all';
  const people = useQuery({
    queryKey: ['search', 'people', term],
    queryFn: () => apiFetch<Page<PersonDto>>(`/search/people?q=${enc(term)}`),
    enabled: all || tab === 'people',
  });
  const posts = useQuery({
    queryKey: ['search', 'posts', term],
    queryFn: () => apiFetch<Page<PostDto>>(`/search/posts?q=${enc(term)}&limit=20`),
    enabled: all || tab === 'posts',
  });
  const listings = useQuery({
    queryKey: ['search', 'listings', term],
    queryFn: () => apiFetch<Page<ListingDto>>(`/market/listings?q=${enc(term)}&limit=20`),
    enabled: all || tab === 'market',
  });
  const messages = useQuery({
    queryKey: ['search', 'messages', term],
    queryFn: () => apiFetch<Page<MessageDto>>(`/search/messages?q=${enc(term)}&limit=20`),
    enabled: all || tab === 'messages',
  });
  const cut = <T,>(items: T[] | undefined) => (all ? items?.slice(0, PREVIEW) : items) ?? [];

  const sections = [
    { id: 'people' as const, title: 'Mọi người', q: people, body: <PeopleList items={cut(people.data?.items)} />, count: people.data?.items.length },
    { id: 'posts' as const, title: 'Bài viết', q: posts, body: <PostList items={cut(posts.data?.items)} />, count: posts.data?.items.length },
    {
      id: 'market' as const,
      title: 'Chợ',
      q: listings,
      body: (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {cut(listings.data?.items).map((l) => (
            <ListingCard key={l.id} listing={l} />
          ))}
        </ul>
      ),
      count: listings.data?.items.length,
    },
    { id: 'messages' as const, title: 'Tin nhắn', q: messages, body: <MessageList items={cut(messages.data?.items)} />, count: messages.data?.items.length },
  ].filter((s) => all || s.id === tab);

  const loaded = sections.every((s) => !s.q.isPending);
  const empty = loaded && sections.every((s) => !s.count);
  if (empty) return <p className="text-muted">Không tìm thấy kết quả nào cho “{term}”.</p>;

  return (
    <div className="flex flex-col gap-4">
      {sections.map((s) =>
        s.q.isPending ? (
          <RowSkeleton key={s.id} rows={2} />
        ) : s.q.isError ? (
          <ErrorNote key={s.id}>{errorMessage(s.q.error, `Không tìm được ${s.title.toLowerCase()}.`)}</ErrorNote>
        ) : s.count ? (
          <section key={s.id} data-testid={`search-${s.id}`} className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">{s.title}</h2>
              {all && (s.count ?? 0) > PREVIEW && (
                <button type="button" onClick={() => onMore(s.id)} className="font-semibold text-info hover:underline">
                  Xem tất cả
                </button>
              )}
            </div>
            {s.body}
          </section>
        ) : null,
      )}
    </div>
  );
}

function PeopleList({ items }: { items: PersonDto[] }) {
  return (
    <Card as="div" className="p-2">
      <ul className="flex flex-col">
        {items.map((p) => (
          <li key={p.id}>
            <Link href={`/u/${p.id}`} data-testid="person" className="flex items-center gap-3 rounded-lg p-2 hover:bg-hover">
              <Avatar name={p.name} id={p.id} src={p.avatarUrl} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-ink">{p.name}</span>
                <span className="block truncate text-sm text-muted">{[ROLE_SHORT[p.role], p.studentCode, p.department].filter(Boolean).join(' · ')}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PostList({ items }: { items: PostDto[] }) {
  const { data: me } = useMe();
  const [gone, setGone] = useState<Set<string>>(new Set());
  return (
    <div className="flex flex-col gap-3">
      {items
        .filter((p) => !gone.has(p.id))
        .map((p) => (
          <PostCard
            key={p.id}
            post={p}
            viewerId={me?.id}
            canDelete={!!me && (me.id === p.author.id || isStaff(me.role))}
            onDeleted={(id) => setGone((s) => new Set(s).add(id))}
            onError={() => undefined}
          />
        ))}
    </div>
  );
}

function MessageList({ items }: { items: MessageDto[] }) {
  const { data: conversations } = useConversations();
  const titles = new Map((conversations ?? []).map((c) => [c.id, c.title]));
  return (
    <Card as="div" className="p-2">
      <ul className="flex flex-col">
        {items.map((m) => (
          <li key={m.id}>
            <Link href={`/chat/${m.conversationId}`} data-testid="message-hit" className="flex items-start gap-3 rounded-lg p-2 hover:bg-hover">
              <Avatar name={m.sender.name} id={m.sender.id} src={m.sender.avatarUrl ?? null} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-muted">
                  {titles.get(m.conversationId) ?? 'Hội thoại'} · {formatRelative(m.createdAt)}
                </span>
                <span className="block text-ink">
                  <span className="font-semibold">{m.sender.name}: </span>
                  <span className="line-clamp-2">{m.body}</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="text-muted">Đang tải...</p>}>
      <SearchView />
    </Suspense>
  );
}
