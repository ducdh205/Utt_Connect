import type { Config } from 'tailwindcss';

/** Mỗi token trỏ tới biến CSS cùng tên. */
const tokens = (...names: string[]) => Object.fromEntries(names.map((n) => [n, `var(--${n})`]));

// Mã màu chỉ khai báo ở app/globals.css (biến CSS); component dùng token, không dùng mã cứng.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ...tokens('canvas', 'surface', 'raised', 'hover', 'line', 'field', 'sk'),
      ...tokens('ink', 'muted', 'info', 'brand', 'brand-soft', 'accent', 'accent-soft', 'accent-ink'),
      ...tokens('bad', 'bad-soft', 'ok', 'online', 'hero'),
      // Chữ/biểu tượng đặt trên nền brand, accent và thanh trên cùng (đổi theo giao diện sáng/tối).
      ...tokens('on-brand', 'on-accent', 'bar', 'on-bar'),
      // Ô màu theo chủ đề bài viết, bìa lớp học và nền ảnh đại diện chữ cái.
      ...tokens('t-study', 't-study-2', 't-life', 't-life-2', 't-qa', 't-qa-2', 't-event', 't-event-2', 't-other', 't-other-2'),
      ...tokens('cov1', 'cov1-2', 'cov2', 'cov2-2', 'cov3', 'cov3-2'),
      ...tokens('av1', 'av2', 'av3', 'av4', 'av5', 'av6'),
      // Trang giới thiệu.
      ...tokens('f-pink', 'f-green', 'f-blue', 'f-yellow', 'f-violet', 'sky1', 'sky2', 'sky3', 'sky4', 'sky5', 'on-sky'),
      // Lớp phủ và chữ trên ảnh: luôn đen/trắng.
      ...tokens('white', 'black'),
    },
    extend: {
      // Bo góc: lg cho nút và ô nhập, 2xl (16px) cho thẻ, 3xl (24px) cho hộp thoại.
      borderRadius: { lg: '12px' },
      boxShadow: { float: 'var(--float)' },
    },
  },
};

export default config;
