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
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadError } from '@/components/ui/LoadError';
import { Loading } from '@/components/ui/Loading';
import { loadFailed } from '@/components/ui/LoadState';
import { PersonRow } from '@/components/ui/PersonRow';
import { RowSkeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useConversations, useMe } from '@/lib/chat';
import { personDetail, usePeople } from '@/lib/people';
import { formatRelative } from '@/lib/time';

export const TABS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'people', label: 'Mọi người' },
  { value: 'posts', label: 'Bài viết' },
  { value: 'groups', label: 'Hội nhóm' },
  { value: 'market', label: 'Chợ' },
  { value: 'messages', label: 'Tin nhắn' },
] as const;

export type Tab = (typeof TABS)[number]['value'];

/** Số kết quả mỗi loại ở tab "Tất cả". */
const PREVIEW = 3;

export const enc = encodeURIComponent;

export function SearchResults({ term, tab, onMore }: { term: string; tab: Tab; onMore: (t: Tab) => void }) {
  const all = tab === 'all';
  const people = usePeople(term, all || tab === 'people');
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
      noun: 'người',
      q: people,
      body: <PeopleList items={cut(people.data?.items)} />,
      count: people.data?.items.length,
    },
    {
      id: 'posts' as const,
      title: 'Bài viết',
      noun: 'bài viết',
      q: posts,
      body: <PostList items={cut(posts.data?.items)} />,
      count: posts.data?.items.length,
    },
    {
      id: 'groups' as const,
      title: 'Hội nhóm',
      noun: 'hội nhóm',
      q: groups,
      body: <GroupList items={cut(groups.data?.items)} />,
      count: groups.data?.items.length,
    },
    {
      id: 'market' as const,
      title: 'Chợ',
      noun: 'tin bán',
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
      noun: 'tin nhắn',
      q: messages,
      body: <MessageList items={cut(messages.data?.items)} />,
      count: messages.data?.items.length,
    },
  ].filter((s) => all || s.id === tab);

  if (sections.every((s) => s.count === 0))
    return <EmptyState title={`Không tìm thấy kết quả nào cho “${term}”.`} hint="Thử gõ ngắn hơn hoặc dùng từ khác." />;
  const failed = sections.filter((s) => loadFailed(s.q));
  const allFailed = failed.length === sections.length;

  return (
    <div className="flex flex-col gap-4">
      {failed.length > 0 && (
        <LoadError
          compact={!allFailed}
          message={allFailed ? 'Không tìm được.' : `Không tìm được ${failed.map((s) => s.noun).join(', ')}.`}
          retrying={failed.some((s) => s.q.isFetching)}
          onRetry={() => failed.forEach((s) => void s.q.refetch())}
        />
      )}
      {sections.map((s) =>
        s.count === undefined ? (
          !failed.includes(s) && (
            <Loading key={s.id} label="Đang tìm…">
              <Card>
                <RowSkeleton rows={2} />
              </Card>
            </Loading>
          )
        ) : s.count > 0 ? (
          <section key={s.id} data-testid={`search-${s.id}`} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">{s.title}</h2>
              {all && s.count > PREVIEW && (
                <button
                  type="button"
                  onClick={() => onMore(s.id)}
                  className="min-h-11 font-semibold text-info hover:underline"
                >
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
    <Card className="px-4 py-2">
      <ul className="flex flex-col divide-y divide-line">
        {items.map((p) => (
          <PersonRow key={p.id} user={p} detail={personDetail(p)} />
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
          />
        ))}
    </div>
  );
}

function MessageList({ items }: { items: MessageDto[] }) {
  const { data: conversations } = useConversations();
  const titles = new Map((conversations ?? []).map((c) => [c.id, c.title]));
  return (
    <Card className="p-2">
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
