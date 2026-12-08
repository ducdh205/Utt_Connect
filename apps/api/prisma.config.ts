import { config } from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Không ghi đè biến đã có (kiểm thử nạp .env.test trước).
config({ path: resolve(__dirname, '../../.env'), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed-cli.ts' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
