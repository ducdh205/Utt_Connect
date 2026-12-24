import { MessageCircle } from 'lucide-react';
import { ConversationList } from './ConversationList';

/** Từ 1024px chia cột (danh sách | khung tin [| thông tin]) cao hết màn hình; dưới đó chỉ hiện một cột. */
export function ChatLayout({ activeId, children }: { activeId?: string; children?: React.ReactNode }) {
  return (
    <div className="lg:grid lg:h-dvh lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
      <div
        className={`${activeId ? 'hidden lg:flex' : 'flex'} min-h-0 flex-col bg-surface pb-24 lg:border-r lg:border-line lg:pb-0`}
      >
        <ConversationList activeId={activeId} />
      </div>
      <div className={`${activeId ? '' : 'hidden lg:flex'} min-h-0 lg:flex lg:flex-col`}>
        {children ?? (
          <div className="hidden h-full flex-col items-center justify-center gap-3 text-muted lg:flex">
            <MessageCircle size={56} aria-hidden className="text-brand" />
            <p>Chọn một hội thoại để bắt đầu nhắn tin.</p>
          </div>
        )}
      </div>
    </div>
  );
}
