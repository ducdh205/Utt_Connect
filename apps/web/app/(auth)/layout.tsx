export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col justify-center gap-6 px-4 py-8">
      <h1 className="text-center text-3xl font-bold text-brand">UTT Connect</h1>
      {children}
    </main>
  );
}
