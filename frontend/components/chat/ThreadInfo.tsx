'use client';

import type { ConversationDto } from '@utt/shared';
import Link from 'next/link';
import { SafetyMenu } from '@/components/safety/SafetyMenu';
import { ConversationAvatar } from './ConversationRow';

/** Bảng thông tin bên phải khung chat: người đang trò chuyện hoặc lớp của nhóm. */
export function ThreadInfo({ conv }: { conv: ConversationDto }) {
  return (
    <aside
      data-testid="thread-info"
      aria-label="Thông tin hội thoại"
      className="absolute inset-x-0 top-16 z-10 flex flex-col items-center gap-3 border-b border-line bg-raised p-4 text-ink shadow-float lg:static lg:w-[320px] lg:shrink-0 lg:border-b-0 lg:border-l lg:bg-surface lg:pt-8 lg:shadow-none"
    >
      <ConversationAvatar c={conv} size="lg" />
      <p className="text-center text-lg font-bold text-ink">{conv.title}</p>
      {conv.peer ? (
        <>
          <p className="text-center">Trò chuyện riêng với {conv.peer.name}.</p>
          <Link
            href={`/u/${conv.peer.id}`}
            className="flex min-h-11 w-full items-center justify-center rounded-lg bg-hover font-semibold text-ink"
          >
            Xem trang cá nhân
          </Link>
          <SafetyMenu
            targetType="USER"
            targetId={conv.peer.id}
            noun="người dùng"
            block={{ userId: conv.peer.id, name: conv.peer.name }}
          />
        </>
      ) : (
        <>
          <p className="text-center">
            {conv.type === 'ANNOUNCEMENT' ? 'Kênh thông báo của lớp.' : 'Nhóm chat của lớp học phần.'}
          </p>
          {conv.sectionId && (
            <Link
              href={`/classes/${conv.sectionId}`}
              className="flex min-h-11 items-center text-lg text-info underline"
            >
              Xem thành viên và thông tin lớp
            </Link>
          )}
        </>
      )}
    </aside>
  );
}
