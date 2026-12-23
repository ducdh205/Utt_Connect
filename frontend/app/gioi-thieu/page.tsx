import type { Viewport } from 'next';
import { Closing } from '@/components/landing/Closing';
import { DaySection } from '@/components/landing/DaySection';
import { Hero } from '@/components/landing/Hero';
import { WhoSection } from '@/components/landing/WhoSection';

// Trang này hiện ở địa chỉ / (xem proxy.ts): trình duyệt không được nhớ, nếu không đăng nhập xong vẫn thấy nó.
export const dynamic = 'force-dynamic';

// Màu thanh trình duyệt, bằng --hero. Thẻ meta không đọc được biến CSS.
export const viewport: Viewport = { themeColor: '#262262' };

export default function LandingPage() {
  return (
    <>
      <Hero />
      <main>
        <DaySection />
        <WhoSection />
      </main>
      <Closing />
    </>
  );
}
