import { BottomNav } from './BottomNav';
import { SideNav } from './SideNav';
import { TopBar } from './TopBar';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas lg:flex">
      <SideNav />
      <div className="min-w-0 flex-1">
        <TopBar />
        <main className="mx-auto w-full max-w-[680px] px-4 pt-4 pb-24 lg:pb-8">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
