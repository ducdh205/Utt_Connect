'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useIsDesktop } from '@/lib/media';
import { Thread } from './Thread';

const MAX_WINDOWS = 2;

interface Dock {
  /** Máy tính: mở cửa sổ chat nổi, bên trái nút "Đoạn chat". Điện thoại hoặc đang ở /chat: chuyển sang trang hội thoại. */
  open: (conversationId: string) => void;
}

const DockContext = createContext<Dock>({ open: () => undefined });

export const useChatDock = () => useContext(DockContext);

export function ChatDockProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const desktop = useIsDesktop();
  const [windows, setWindows] = useState<{ id: string; minimized: boolean }[]>([]);
  const onChatPage = pathname === '/chat' || pathname.startsWith('/chat/');

  const open = useCallback(
    (id: string) => {
      if (!desktop || onChatPage) {
        router.push(`/chat/${id}`);
        return;
      }
      setWindows((w) => [{ id, minimized: false }, ...w.filter((x) => x.id !== id)].slice(0, MAX_WINDOWS));
    },
    [desktop, onChatPage, router],
  );
  const value = useMemo(() => ({ open }), [open]);

  return (
    <DockContext.Provider value={value}>
      {children}
      {desktop && !onChatPage && windows.length > 0 && (
        <div data-testid="chat-dock" className="fixed right-21 bottom-0 z-30 flex flex-row-reverse items-end gap-3">
          {windows.map((w) => (
            <div
              key={w.id}
              className={`w-[320px] overflow-hidden rounded-t-lg bg-raised shadow-float xl:w-[340px] ${w.minimized ? 'h-12' : 'h-[460px]'}`}
            >
              <Thread
                id={w.id}
                variant="dock"
                minimized={w.minimized}
                onToggleMinimize={() =>
                  setWindows((l) => l.map((x) => (x.id === w.id ? { ...x, minimized: !x.minimized } : x)))
                }
                onClose={() => setWindows((l) => l.filter((x) => x.id !== w.id))}
              />
            </div>
          ))}
        </div>
      )}
    </DockContext.Provider>
  );
}
