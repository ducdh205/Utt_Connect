// Xóa sạch dữ liệu ứng dụng (mọi bảng, trừ bảng migrate) và Redis của .env để seed lại từ đầu. Dùng cho `npm run demo:reset`.
import { config } from 'dotenv';
import Redis from 'ioredis';
import { resolve } from 'node:path';
import { createPrisma } from '../src/common/prisma.service';

config({ path: resolve(__dirname, '../../../.env'), quiet: true });

async function main() {
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/uttconnect(_test)?(\?.*)?$/.test(url)) {
    throw new Error('Từ chối xóa: DATABASE_URL không trỏ tới CSDL "uttconnect".');
  }
  const prisma = createPrisma(url);
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379/0');
  try {
    const rows = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (rows.length > 0) {
      await prisma.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"public"."${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    }
    await redis.flushdb();
    console.log(`Đã xóa dữ liệu ${rows.length} bảng và Redis.`);
  } finally {
    redis.disconnect();
    await prisma.$disconnect();
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
