import { ConversationList } from './ConversationList';

/** Từ 1024px chia hai cột (danh sách | khung tin); dưới đó chỉ hiện một cột. */
export function ChatLayout({ activeId, children }: { activeId?: string; children?: React.ReactNode }) {
  return (
    <div className="relative lg:left-1/2 lg:grid lg:w-[min(960px,calc(100vw-20rem))] lg:-translate-x-1/2 lg:grid-cols-[320px_1fr] lg:gap-4">
      <div className={`${activeId ? 'hidden lg:block' : ''} lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto`}>
        <ConversationList activeId={activeId} />
      </div>
      <div className={activeId ? '' : 'hidden lg:block'}>
        {children ?? (
          <p className="hidden rounded-lg border border-line bg-surface p-6 text-muted lg:block">Chọn một hội thoại để bắt đầu nhắn tin.</p>
        )}
      </div>
    </div>
  );
}
