import { ChatProvider } from '@/components/chat/ChatProvider';
import { PendingGuard } from '@/components/shell/PendingGuard';
import { AppShell } from '@/components/shell/AppShell';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatProvider>
      <PendingGuard />
      <AppShell>{children}</AppShell>
    </ChatProvider>
  );
}
