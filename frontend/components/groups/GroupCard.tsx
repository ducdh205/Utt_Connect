/* eslint-disable @next/next/no-img-element */
import { GROUP_ROLE_LABELS, GROUP_VISIBILITY_LABELS, type SocialGroupDto } from '@utt/shared';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';

function statusOf(g: SocialGroupDto): string | null {
  const waiting = g.pendingMembers + g.pendingPosts;
  if (waiting > 0) return `${waiting} việc chờ duyệt`;
  if (g.myStatus === 'ACTIVE') return g.myRole === 'MEMBER' || !g.myRole ? 'Đã vào' : GROUP_ROLE_LABELS[g.myRole];
  if (g.myStatus === 'REQUESTED') return 'Đang chờ duyệt';
  if (g.myStatus === 'INVITED') return 'Được mời';
  return null;
}

function GroupCard({ group: g }: { group: SocialGroupDto }) {
  const status = statusOf(g);
  return (
    <Card as="li" data-testid="group-card">
      <Link href={`/groups/${g.id}`} className="flex items-center gap-3 rounded-lg p-3 hover:bg-hover">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-linear-to-br from-av1 to-av3 text-white">
          {g.coverUrl ? (
            <img src={g.coverUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <Users size={28} aria-hidden />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-bold break-words text-ink">{g.name}</span>
          <span className="block text-sm text-muted">
            {GROUP_VISIBILITY_LABELS[g.visibility]} · {g.memberCount} thành viên
          </span>
          {status ? (
            <span className="mt-1 inline-block rounded-full bg-brand-soft px-2 text-sm font-semibold text-brand">
              {status}
            </span>
          ) : (
            g.description && <span className="line-clamp-1 text-sm text-ink">{g.description}</span>
          )}
        </span>
      </Link>
    </Card>
  );
}

export function GroupList({ items, label }: { items: SocialGroupDto[]; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-2">
      {items.map((g) => (
        <GroupCard key={g.id} group={g} />
      ))}
    </ul>
  );
}
