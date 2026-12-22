import type { Config } from 'tailwindcss';

// Mã màu chỉ khai báo ở app/globals.css (biến CSS); component dùng token, không dùng mã cứng.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      brand: 'var(--brand)',
      accent: 'var(--accent)',
      info: 'var(--info)',
      ink: 'var(--ink)',
      line: 'var(--line)',
      surface: 'var(--surface)',
      canvas: 'var(--canvas)',
      muted: 'var(--muted)',
      hover: 'var(--hover)',
      'brand-soft': 'var(--brand-soft)',
      av1: 'var(--av1)',
      av2: 'var(--av2)',
      av3: 'var(--av3)',
      av4: 'var(--av4)',
      av5: 'var(--av5)',
      av6: 'var(--av6)',
      online: 'var(--online)',
      // Chữ/biểu tượng đặt trên nền brand, accent và thanh trên cùng (đổi theo giao diện sáng/tối).
      'on-brand': 'var(--on-brand)',
      'on-accent': 'var(--on-accent)',
      bar: 'var(--bar)',
      'on-bar': 'var(--on-bar)',
      // Lớp phủ và chữ trên ảnh: luôn đen/trắng.
      white: 'var(--white)',
      black: 'var(--black)',
    },
    extend: {
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
    },
  },
};

export default config;
