'use client';

import { useQuery } from '@tanstack/react-query';
import {
  isStaff,
  type ListingDto,
  type MessageDto,
  type Page,
  type PersonDto,
  type PostDto,
  type SocialGroupDto,
} from '@utt/shared';
import Link from 'next/link';
import { useState } from 'react';
import { PostCard } from '@/components/feed/PostCard';
import { GroupList } from '@/components/groups/GroupCard';
import { ListingCard } from '@/components/market/ListingCard';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { ErrorNote } from '@/components/ui/ErrorNote';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, errorMessage } from '@/lib/api';
import { useConversations, useMe } from '@/lib/chat';
import { formatRelative } from '@/lib/time';

export const TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'people', label: 'Mọi người' },
  { id: 'posts', label: 'Bài viết' },
  { id: 'groups', label: 'Hội nhóm' },
  { id: 'market', label: 'Chợ' },
  { id: 'messages', label: 'Tin nhắn' },
] as const;

export type Tab = (typeof TABS)[number]['id'];

/** Số kết quả mỗi loại ở tab "Tất cả". */
const PREVIEW = 3;

const ROLE_SHORT: Record<string, string | null> = {
  LECTURER: 'Giảng viên',
  STUDENT: 'Sinh viên',
  MODERATOR: null,
  ADMIN: null,
};

export const enc = encodeURIComponent;

export function SearchResults({ term, tab, onMore }: { term: string; tab: Tab; onMore: (t: Tab) => void }) {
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
  const groups = useQuery({
    queryKey: ['search', 'groups', term],
    queryFn: () => apiFetch<Page<SocialGroupDto>>(`/groups?q=${enc(term)}&limit=20`),
    enabled: all || tab === 'groups',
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
    {
      id: 'people' as const,
      title: 'Mọi người',
      q: people,
      body: <PeopleList items={cut(people.data?.items)} />,
      count: people.data?.items.length,
    },
    {
      id: 'posts' as const,
      title: 'Bài viết',
      q: posts,
      body: <PostList items={cut(posts.data?.items)} />,
      count: posts.data?.items.length,
    },
    {
      id: 'groups' as const,
      title: 'Hội nhóm',
      q: groups,
      body: <GroupList items={cut(groups.data?.items)} />,
      count: groups.data?.items.length,
    },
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
    {
      id: 'messages' as const,
      title: 'Tin nhắn',
      q: messages,
      body: <MessageList items={cut(messages.data?.items)} />,
      count: messages.data?.items.length,
    },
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
            <Link
              href={`/u/${p.id}`}
              data-testid="person"
              className="flex items-center gap-3 rounded-lg p-2 hover:bg-hover"
            >
              <Avatar name={p.name} id={p.id} src={p.avatarUrl} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-ink">{p.name}</span>
                <span className="block truncate text-sm text-muted">
                  {[ROLE_SHORT[p.role], p.studentCode, p.department].filter(Boolean).join(' · ')}
                </span>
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
            <Link
              href={`/chat/${m.conversationId}`}
              data-testid="message-hit"
              className="flex items-start gap-3 rounded-lg p-2 hover:bg-hover"
            >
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
