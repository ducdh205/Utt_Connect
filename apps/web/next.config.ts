import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  // Cho phép mở dev server qua proxy, tunnel hoặc IP trong mạng LAN.
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.ngrok-free.app', '*.ngrok-free.dev', '*.ngrok.app', '*.ngrok.io'],
};

export default config;
