import { MessageCircle, Megaphone } from 'lucide-react';
import { DottedLetter } from '@/components/landing/DottedLetter';
import { DayBox, IconBox, SampleCard } from '@/components/landing/SampleCard';
import { WordMark } from '@/components/landing/WordMark';

/** Trang đăng nhập và chờ duyệt: mảng tím bên trái (điện thoại ở trên), phần việc cần làm ở nền thẻ. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:grid lg:grid-cols-[1.05fr_1fr]">
      <header className="flex flex-col bg-hero px-5 pt-5 pb-11 lg:px-14 lg:py-10">
        {/* Thẻ mẫu bên dưới nằm ngoài .on-hero để giữ màu chữ của thẻ. */}
        <div className="on-hero contents">
          <WordMark />
          <h1
            aria-label="Vào học thôi"
            className="mt-4 text-[1.75rem] leading-[1.1] font-extrabold tracking-[-.02em] lg:mt-auto lg:mb-6 lg:text-[clamp(64px,7.4vw,104px)] lg:tracking-[-.045em]"
          >
            <span aria-hidden>
              Vào h<DottedLetter>o</DottedLetter>c thôi
            </span>
          </h1>
        </div>
        <div aria-hidden className="mb-auto hidden max-w-[360px] flex-col gap-3 lg:flex">
          <SampleCard lead={<IconBox icon={Megaphone} />} title="Cơ sở dữ liệu" note="Thứ Năm đổi sang phòng A2-305" />
          <SampleCard lead={<IconBox icon={MessageCircle} />} title="Đỗ Thu An" note="Tối nay ghép phần ERD nhé?" />
          <SampleCard lead={<DayBox day="T6" soon />} title="Bài tập 3: chuẩn hóa 3NF" note="Còn 2 ngày" strong />
        </div>
      </header>
      <main className="-mt-6 flex grow justify-center rounded-t-3xl bg-surface px-5 pt-7 pb-8 lg:mt-0 lg:items-center lg:rounded-none">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
