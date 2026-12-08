import { ChatProvider } from '@/components/chat/ChatProvider';
import { AppShell } from '@/components/shell/AppShell';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatProvider>
      <AppShell>{children}</AppShell>
    </ChatProvider>
  );
}
