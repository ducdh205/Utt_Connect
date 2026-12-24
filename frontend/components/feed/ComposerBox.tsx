'use client';

import { ImagePlus } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { useMe } from '@/lib/chat';

/** Ô "Bạn đang nghĩ gì?" ở đầu bảng tin, trang nhóm và trang cá nhân của mình: bấm mở hộp thoại Tạo bài viết. */
export function ComposerBox({ onOpen }: { onOpen: (withImage: boolean) => void }) {
  const { data: me } = useMe();
  const firstName = me?.name.trim().split(/\s+/).pop();
  return (
    <Card className="flex flex-wrap items-center gap-x-1 gap-y-2 py-3 pr-2 pl-3">
      {me && (
        <Link href={`/u/${me.id}`} aria-label="Trang cá nhân của bạn" className="-m-0.5 p-0.5">
          <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" />
        </Link>
      )}
      <button
        type="button"
        onClick={() => onOpen(false)}
        className="ml-1 min-h-11 min-w-0 flex-1 basis-28 truncate rounded-full bg-hover px-3 text-left text-muted hover:bg-brand-soft"
      >
        {firstName ? `${firstName} ơi, bạn đang nghĩ gì thế?` : 'Bạn đang nghĩ gì thế?'}
      </button>
      <button
        type="button"
        aria-label="Ảnh"
        title="Đăng ảnh"
        onClick={() => onOpen(true)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ok hover:bg-hover"
      >
        <ImagePlus size={24} aria-hidden />
      </button>
    </Card>
  );
}
