import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  // Thư mục build đổi được (NEXT_DIST_DIR) để kiểm tra bản build mà không đè `.next` của `next dev` đang chạy.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Chỉ dùng cho `npm run dev`: cho phép mở dev server (kể cả socket HMR) qua proxy, tunnel hoặc IP trong mạng LAN.
  // Người dùng thử nên được phục vụ bằng bản build (`npm run demo` chạy next build + next start, không có HMR).
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.ngrok-free.app', '*.ngrok-free.dev', '*.ngrok.app', '*.ngrok.io', '*.trycloudflare.com'],
};

export default config;
