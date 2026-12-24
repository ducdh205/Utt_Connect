import { ButtonLink } from '@/components/ui/Button';
import { DottedLetter } from './DottedLetter';
import { WordMark } from './WordMark';

const FOOT_LINK = 'inline-flex min-h-11 items-center hover:underline';

export function Closing() {
  return (
    <div className="on-hero">
      <section className="rise mx-auto max-w-[1180px] px-5 py-14 lg:py-22">
        <h2
          aria-label="Vào học thôi"
          className="text-[clamp(48px,14vw,120px)] leading-[1.12] font-extrabold tracking-[-.045em]"
        >
          <span aria-hidden>
            Vào h<DottedLetter>o</DottedLetter>c thôi
          </span>
        </h2>
        <p className="mt-3 mb-6 max-w-[46ch] text-lg text-muted">
          Đăng nhập bằng tài khoản được cấp. Bản dùng thử, xin đừng nhập thông tin cá nhân thật.
        </p>
        <ButtonLink href="/login" className="min-h-13 px-5 text-[1.0625rem]">
          Đăng nhập
        </ButtonLink>
      </section>
      <footer className="border-t border-white/15">
        <div className="mx-auto max-w-[1180px] px-5 pt-9 pb-11 text-muted">
          <WordMark />
          <div className="my-3.5 flex flex-wrap gap-x-6">
            <a href="#ngay" className={FOOT_LINK}>
              Một ngày ở trường
            </a>
            <a href="#ai" className={FOOT_LINK}>
              Sinh viên và giảng viên
            </a>
            <a href="/login" className={FOOT_LINK}>
              Đăng nhập
            </a>
          </div>
          <p className="text-sm">
            Mạng xã hội nội bộ dành cho sinh viên và giảng viên UTT. Nội dung trên trang này là dữ liệu mẫu.
          </p>
        </div>
      </footer>
    </div>
  );
}
