'use client';

import type { ConversationDto } from '@utt/shared';
import { ArrowLeft, Info, Maximize2, Minus, X } from 'lucide-react';
import Link from 'next/link';
import { ConversationAvatar } from './ConversationRow';

const iconBtn = 'flex size-[44px] shrink-0 items-center justify-center rounded-full text-brand hover:bg-hover';

function subtitle(conv: ConversationDto | undefined): string {
  if (!conv) return '';
  if (conv.type === 'DIRECT') return 'Trò chuyện riêng';
  return conv.type === 'ANNOUNCEMENT' ? 'Kênh thông báo của lớp' : 'Nhóm chat lớp học phần';
}

/** Đầu khung chat: tên hội thoại và các nút (thu nhỏ, đóng khi là cửa sổ nổi; thông tin khi là trang riêng). */
export function ThreadHeader({
  id,
  conv,
  dock,
  minimized,
  infoOpen,
  onToggleInfo,
  onToggleMinimize,
  onClose,
}: {
  id: string;
  conv: ConversationDto | undefined;
  dock: boolean;
  minimized?: boolean;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onToggleMinimize?: () => void;
  onClose?: () => void;
}) {
  return (
    <header
      className={`relative flex shrink-0 items-center gap-1 border-b border-line bg-surface px-2 text-ink ${dock ? 'min-h-12' : 'min-h-16'}`}
    >
      {!dock && (
        <Link href="/chat" aria-label="Quay lại danh sách" className={`${iconBtn} lg:hidden`}>
          <ArrowLeft size={22} aria-hidden />
        </Link>
      )}
      {dock ? (
        <button
          type="button"
          onClick={onToggleMinimize}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-hover"
        >
          {conv && <ConversationAvatar c={conv} size="sm" />}
          <span className="truncate font-bold">{conv?.title ?? 'Hội thoại'}</span>
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2 p-1">
          {conv && <ConversationAvatar c={conv} size="md" />}
          <div className="min-w-0">
            <h1 className="truncate text-[1.0625rem] font-bold" data-testid="thread-title">
              {conv?.title ?? 'Hội thoại'}
            </h1>
            <p className="truncate text-sm text-muted">{subtitle(conv)}</p>
          </div>
        </div>
      )}
      {dock ? (
        <>
          <Link href={`/chat/${id}`} aria-label="Mở trong Tin nhắn" className={iconBtn}>
            <Maximize2 size={18} aria-hidden />
          </Link>
          <button
            type="button"
            aria-label={minimized ? 'Mở rộng cửa sổ chat' : 'Thu nhỏ cửa sổ chat'}
            onClick={onToggleMinimize}
            className={iconBtn}
          >
            <Minus size={20} aria-hidden />
          </button>
          <button type="button" aria-label="Đóng cửa sổ chat" onClick={onClose} className={iconBtn}>
            <X size={20} aria-hidden />
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label="Thông tin hội thoại"
          aria-expanded={infoOpen}
          onClick={onToggleInfo}
          className={iconBtn}
        >
          <Info size={22} aria-hidden className={infoOpen ? 'fill-brand text-on-brand' : undefined} />
        </button>
      )}
    </header>
  );
}
