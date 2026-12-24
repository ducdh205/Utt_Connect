import { ButtonLink } from '@/components/ui/Button';
import { BlockStage } from './BlockStage';
import { DottedLetter } from './DottedLetter';
import { WordMark } from './WordMark';

const NAV_LINK = 'hidden min-h-11 items-center font-semibold underline-offset-4 hover:underline lg:inline-flex';

/** Khối tính năng rơi khắp thẻ <header>, nên chữ và nút ở đây đều nằm lớp trên (z-10). */
export function Hero() {
  return (
    <header className="on-hero relative overflow-clip">
      <div className="mx-auto flex min-h-svh max-w-[1360px] flex-col px-5 pb-4 lg:px-10">
        <nav aria-label="Trang giới thiệu" className="relative z-10 flex min-h-17 flex-wrap items-center gap-x-7 gap-y-2 py-3">
          <span className="mr-auto">
            <WordMark />
          </span>
          <a href="#ngay" className={NAV_LINK}>
            Một ngày ở trường
          </a>
          <a href="#ai" className={NAV_LINK}>
            Sinh viên và giảng viên
          </a>
          <ButtonLink href="/login">Đăng nhập</ButtonLink>
        </nav>
        <h1
          aria-label="Cả trường một chỗ"
          className="relative z-10 mt-3 text-[clamp(52px,17.2vw,150px)] leading-[1.1] font-extrabold tracking-[-.045em] lg:text-[min(11.4vw,152px)] lg:whitespace-nowrap"
        >
          <span aria-hidden className="-my-[.13em] block overflow-clip py-[.13em] lg:inline-block lg:align-top">
            <span className="line-up block">Cả trường</span>
          </span>
          <span aria-hidden className="line-in block lg:ml-[.2em] lg:inline-block lg:align-top">
            m<DottedLetter drop>ô</DottedLetter>t chỗ
          </span>
        </h1>
        <div className="grid grow content-start gap-x-10 lg:grid-cols-[1.2fr_1fr] lg:content-between">
          <div className="relative z-10">
            <p className="mt-3 max-w-[42ch] text-lg text-muted lg:text-xl">
              Bảng tin, tin nhắn, lớp học, tài liệu và chợ sinh viên, trong một nơi dành riêng cho trường mình.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <ButtonLink href="/login" className="min-h-12 px-5">
                Đăng nhập
              </ButtonLink>
              <ButtonLink href="#ngay" variant="outline" className="min-h-12 px-5">
                Xem bên trong
              </ButtonLink>
            </div>
          </div>
          <BlockStage />
        </div>
      </div>
    </header>
  );
}
