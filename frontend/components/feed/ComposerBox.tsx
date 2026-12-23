'use client';

import { ImagePlus, PenLine } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { useMe } from '@/lib/chat';

/** Ô "Bạn đang nghĩ gì?" ở đầu bảng tin và trang cá nhân của mình: bấm mở hộp thoại Tạo bài viết. */
export function ComposerBox({ onOpen }: { onOpen: (withImage: boolean) => void }) {
  const { data: me } = useMe();
  const firstName = me?.name.trim().split(/\s+/).pop();
  return (
    <Card className="flex flex-col gap-2 px-4 pt-3 pb-2">
      <div className="flex items-center gap-2">
        {me && (
          <Link href={`/u/${me.id}`} aria-label="Trang cá nhân của bạn">
            <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" />
          </Link>
        )}
        <button
          type="button"
          onClick={() => onOpen(false)}
          className="min-h-10 flex-1 rounded-full bg-hover px-4 text-left text-muted hover:bg-line/60"
        >
          {firstName ? `${firstName} ơi, bạn đang nghĩ gì thế?` : 'Bạn đang nghĩ gì thế?'}
        </button>
      </div>
      <div className="flex border-t border-line pt-1">
        <button
          type="button"
          onClick={() => onOpen(true)}
          className="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg font-semibold text-muted hover:bg-hover"
        >
          <ImagePlus size={22} aria-hidden className="text-av4" />
          Ảnh
        </button>
        <button
          type="button"
          aria-label="Đăng bài"
          onClick={() => onOpen(false)}
          className="flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg font-semibold text-muted hover:bg-hover"
        >
          <PenLine size={22} aria-hidden className="text-accent" />
          <span aria-hidden>Viết bài</span>
        </button>
      </div>
    </Card>
  );
}
