/** Trang đăng nhập / chờ duyệt: máy tính chia hai cột (giới thiệu | thẻ đăng nhập), điện thoại xếp dọc. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[980px] flex-col justify-center gap-8 px-4 py-8 lg:flex-row lg:items-center lg:justify-between lg:gap-16">
      <div className="flex flex-col items-center gap-2 text-center lg:max-w-[500px] lg:items-start lg:text-left">
        <h1 className="text-4xl font-bold text-brand lg:text-6xl">UTT Connect</h1>
        <p className="text-lg text-ink lg:text-2xl lg:leading-snug">
          Kết nối sinh viên và giảng viên UTT: bảng tin, nhắn tin, lớp học và chợ sinh viên ở một nơi.
        </p>
      </div>
      <div className="w-full max-w-[420px] self-center">{children}</div>
    </main>
  );
}
