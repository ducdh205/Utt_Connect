import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { Announcer } from '@/components/ui/Announcer';
import { THEME_BOOT_SCRIPT } from '@/lib/theme-boot';

// Hanken Grotesk tách hai tệp theo bộ chữ, trình duyệt chọn theo unicode-range.
// Phông Việt đứng trước nên không được có phông thế chỗ, nếu không phông thế chỗ giành hết chữ Latin.
const hankenVi = localFont({
  src: './fonts/hanken-vi.woff2',
  weight: '100 900',
  variable: '--font-vi',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
    },
  ],
});
const hankenLatin = localFont({
  src: './fonts/hanken-latin.woff2',
  weight: '100 900',
  variable: '--font-latin',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    },
  ],
});

export const metadata: Metadata = {
  title: 'UTT Connect',
  description: 'Mạng xã hội nội bộ dành cho sinh viên và giảng viên UTT',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'UTT Connect', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme do THEME_BOOT_SCRIPT đặt trước khi hydrate nên khác bản dựng trên máy chủ.
    <html lang="vi" className={`${hankenVi.variable} ${hankenLatin.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <Announcer />
      </body>
    </html>
  );
}
