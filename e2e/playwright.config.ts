import { defineConfig, devices } from '@playwright/test';

const API_PORT = process.env.API_PORT ?? '4000';
const WEB_PORT = process.env.WEB_PORT ?? '3000';
const PROXY_PORT = process.env.PROXY_PORT ?? '8080';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PROXY_PORT}`,
  },
  projects: [
    // Mặc định mọi kiểm thử chạy ở 375px (Pixel 5). demo.spec.ts chạy thêm ở 1280px.
    { name: 'mobile-375', use: { ...devices['Pixel 5'], viewport: { width: 375, height: 800 } } },
    { name: 'desktop-1280', testMatch: 'demo.spec.ts', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
  // Dùng lại server đang chạy nếu có; không thì tự bật. Mọi truy cập đi qua proxy Caddy (docker compose up).
  webServer: [
    {
      command: 'npm run dev -w apps/api',
      cwd: '..',
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: true,
      timeout: 300_000,
    },
    {
      command: 'npm run dev -w apps/web',
      cwd: '..',
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: true,
      timeout: 300_000,
    },
  ],
});
