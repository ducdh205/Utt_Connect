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
    },
    extend: {
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
    },
  },
};

export default config;
