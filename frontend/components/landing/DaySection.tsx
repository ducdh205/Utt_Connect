import { FileText, Megaphone, ShoppingBag, Users } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { DAY } from './content';
import { DayBox, IconBox, SampleCard } from './SampleCard';

/** Cảnh mẫu của từng mốc, cùng thứ tự với `DAY`. */
const SCENES = [
  <>
    <SampleCard lead={<IconBox icon={Megaphone} />} title="Đổi phòng buổi thứ Năm" note="Thông báo · Cơ sở dữ liệu" />
    <SampleCard lead={<DayBox day="T6" soon />} title="Bài tập 3: chuẩn hóa 3NF" note="Còn 2 ngày" strong />
  </>,
  <>
    <SampleCard lead={<Avatar name="Trần Quân" />} title="Khi nào một bảng đạt 3NF?" note="Hỏi đáp · 3 trả lời" />
    <SampleCard lead={<IconBox icon={FileText} />} title="Slide chương 4: Chuẩn hóa" note="PDF · Phạm Thanh Lộc · Cả môn" />
  </>,
  <>
    <SampleCard lead={<IconBox icon={ShoppingBag} />} title="Máy tính cầm tay, còn mới" note="250.000 đ" strong />
    <SampleCard lead={<IconBox icon={Users} />} title="Hội chạy bộ buổi sáng" note="Hội nhóm · Bài mới được ghim" />
  </>,
  <div className="flex flex-col gap-2 rounded-2xl bg-raised p-4 text-ink shadow-float">
    <span className="text-sm text-muted">Ngô Hải Hòa</span>
    <div className="flex items-end gap-2">
      <Avatar name="Ngô Hải Hòa" size="sm" />
      <p className="rounded-2xl rounded-bl-md bg-hover px-3.5 py-2">Họp nhóm 8 giờ tối được không?</p>
    </div>
    <p className="self-end rounded-2xl rounded-br-md bg-brand px-3.5 py-2 text-on-brand">Được, để mình gửi file ERD</p>
    <span className="self-end text-sm text-muted">đã xem bởi 3/4 · 16:32</span>
  </div>,
  <div className="flex flex-col gap-2 rounded-2xl bg-raised p-4 text-ink shadow-float">
    <b className="text-info">Phụ thuộc bắc cầu là gì?</b>
    <p>Theo tài liệu môn học: A quyết định B, B quyết định C, nên A quyết định C qua B.</p>
    <span className="flex items-center gap-2 text-sm font-semibold">
      <FileText size={18} className="shrink-0" />
      Slide chương 4, trang 12
    </span>
  </div>,
];

export function DaySection() {
  return (
    <section id="ngay" className="mx-auto max-w-[1180px] px-5 pt-16 lg:pt-26">
      <h2 className="text-[clamp(2rem,8.6vw,3rem)] leading-tight font-extrabold tracking-tight">Một ngày ở trường</h2>
      {DAY.map((step, i) => {
        const night = i === DAY.length - 1;
        return (
          <article key={step.time} className="grid grid-cols-1 items-center gap-6 py-8 lg:grid-cols-[1fr_1.15fr] lg:gap-18 lg:py-12">
            <div className="lg:order-1">
              <p className="mb-1.5 font-bold text-info lg:text-lg">{step.time}</p>
              <h3 className="mb-2.5 text-2xl leading-tight font-extrabold tracking-tight text-balance lg:text-4xl">
                {step.title}
              </h3>
              <p className="max-w-[44ch] text-[1.0625rem] text-muted lg:text-lg">{step.text}</p>
            </div>
            <div
              aria-hidden
              className={`relative -order-1 overflow-hidden rounded-3xl px-4 pt-4 pb-8 lg:order-2 lg:rounded-[32px] lg:px-12 lg:pt-6 lg:pb-16 ${step.sky}`}
            >
              <div className={`absolute top-0 left-[62%] h-[340px] origin-bottom lg:h-[480px] ${step.sun}`}>
                <div
                  className={`absolute top-5 -left-10 h-20 w-20 rounded-full lg:top-11 lg:-left-16 lg:h-32 lg:w-32 ${night ? 'bg-white' : 'bg-accent'}`}
                />
              </div>
              <p
                className={`relative text-4xl font-extrabold tracking-tight tabular-nums lg:text-6xl ${night ? 'text-white' : 'text-on-sky'}`}
              >
                {step.time}
              </p>
              <div className="relative mt-5 grid gap-3 lg:mt-16">{SCENES[i]}</div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
