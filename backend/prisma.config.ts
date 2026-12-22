import { config } from 'dotenv';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Không ghi đè biến đã có (kiểm thử nạp .env.test trước).
config({ path: resolve(__dirname, '../.env'), quiet: true });

export default defineConfig({
  schema: 'src/models/schema.prisma',
  migrations: { path: 'src/migrations', seed: 'tsx seeds/seed-cli.ts' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
