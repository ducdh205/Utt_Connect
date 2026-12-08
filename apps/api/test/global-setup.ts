import { config } from 'dotenv';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

export default async function globalSetup() {
  config({ path: resolve(__dirname, '../../../.env.test'), override: true, quiet: true });
  if (!process.env.DATABASE_URL?.endsWith('/uttconnect_test')) {
    throw new Error('Từ chối reset: DATABASE_URL không trỏ tới uttconnect_test');
  }
  execSync('npx prisma migrate reset --force', {
    cwd: resolve(__dirname, '..'),
    stdio: 'pipe',
    env: process.env,
  });
}
