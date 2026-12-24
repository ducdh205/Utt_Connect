'use client';

import { Users } from 'lucide-react';
import { useState } from 'react';
import { SlideIn } from '@/components/ui/SlideIn';
import { Tabs } from '@/components/ui/Tabs';
import { ROLES } from './content';
import { DayBox, IconBox, SampleCard } from './SampleCard';

type Role = keyof typeof ROLES;
const TABS: { value: Role; label: string }[] = [
  { value: 'student', label: 'Sinh viên' },
  { value: 'lecturer', label: 'Giảng viên' },
];

const SAMPLES: Record<Role, React.ReactNode> = {
  student: (
    <>
      <SampleCard lead={<DayBox day="T6" soon />} title="Bài tập 3: chuẩn hóa 3NF" note="Còn 2 ngày" strong />
      <SampleCard lead={<DayBox day="T3" />} title="Báo cáo nhóm lần 1" note="Còn 6 ngày" />
      <SampleCard lead={<DayBox day="T4" />} title="Thi giữa kỳ" note="Còn 14 ngày" />
    </>
  ),
  lecturer: (
    <>
      <div className="flex flex-col items-start gap-3 rounded-2xl bg-raised p-4 text-ink shadow-float">
        <b>Thông báo mới · Cơ sở dữ liệu, Lớp 02</b>
        <p>Buổi học thứ Năm chuyển sang phòng A2-305, giờ học giữ nguyên.</p>
        <span className="rounded-lg bg-accent px-4 py-2.5 font-bold text-on-accent">Đăng thông báo</span>
      </div>
      <SampleCard lead={<IconBox icon={Users} />} title="Danh sách lớp" note="62 sinh viên, lớp trưởng Vũ Xuân Lan" />
    </>
  ),
};

export function WhoSection() {
  const [role, setRole] = useState<Role>('student');
  return (
    // Máy tính: mép trên bo tròn, đè lên nền trời của mục "Một ngày".
    <section
      id="ai"
      className="bg-canvas px-5 pt-10 pb-18 lg:relative lg:z-10 lg:-mt-10 lg:rounded-t-[40px] lg:px-[max(1.25rem,50%-570px)] lg:pt-22 lg:pb-28"
    >
      <h2 className="rise mb-4 text-[clamp(2rem,8.6vw,3rem)] leading-tight font-extrabold tracking-tight">
        Bạn là ai trong lớp?
      </h2>
      <Tabs items={TABS} value={role} onChange={setRole} label="Vai trò" panelId="ai-noi-dung" idPrefix="ai" />
      <div id="ai-noi-dung" role="tabpanel" aria-labelledby={`ai-${role}`} className="rise mt-6 overflow-x-clip">
        <SlideIn id={role} index={role === 'student' ? 0 : 1}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-center lg:gap-16">
            <ul>
              {ROLES[role].map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-3.5 border-t border-line py-4">
                  <Icon aria-hidden className="mt-0.5 shrink-0 text-info" />
                  <div>
                    <b className="text-lg">{title}</b>
                    <p className="text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div
              aria-hidden
              className="flex min-h-[300px] flex-col justify-center gap-3 rounded-3xl bg-brand-soft p-5 lg:min-h-[420px] lg:p-10"
            >
              {SAMPLES[role]}
            </div>
          </div>
        </SlideIn>
      </div>
    </section>
  );
}
