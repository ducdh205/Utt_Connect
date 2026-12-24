'use client';

import { Ellipsis, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Popover } from '@/components/ui/Popover';
import { useMe } from '@/lib/chat';
import { logout } from '@/lib/session';

/** Tài khoản ở đáy menu trái: trang cá nhân và đăng xuất. */
export function AccountMenu() {
  const { data: me } = useMe();
  return (
    <Popover
      label="Tài khoản của bạn"
      placement="top-start"
      buttonClassName="flex min-h-14 w-full items-center gap-3 rounded-[14px] px-3 text-left font-semibold text-ink hover:bg-hover"
      button={
        <>
          {me ? (
            <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="sm" />
          ) : (
            <span className="h-8 w-8 rounded-full bg-sk" />
          )}
          <span className="min-w-0 flex-1 truncate">{me?.name}</span>
          <Ellipsis size={20} aria-hidden className="shrink-0 text-muted" />
        </>
      }
      panelClassName="w-[300px] p-2"
    >
      {(close) => (
        <div className="flex flex-col gap-1">
          {me && (
            <Link href={`/u/${me.id}`} onClick={close} className="flex items-center gap-3 rounded-lg p-2 hover:bg-hover">
              <Avatar name={me.name} id={me.id} src={me.avatarUrl} size="md" />
              <span className="min-w-0">
                <span className="block truncate font-bold">{me.name}</span>
                <span className="block text-sm text-muted">Xem trang cá nhân của bạn</span>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              close();
              void logout();
            }}
            className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-left font-semibold hover:bg-hover"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-hover">
              <LogOut size={20} aria-hidden />
            </span>
            Đăng xuất
          </button>
        </div>
      )}
    </Popover>
  );
}
