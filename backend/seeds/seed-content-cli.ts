import { AppModule } from '../src/app.module';
import { loadEnv } from '../src/config/env';
// Chạy seed nội dung demo (bài viết, tin nhắn, tài liệu PDF, tin bán, hội nhóm, bài Cộng đồng, trang CLB) vào CSDL trong .env.
// Cần metadata của decorator nên không chạy bằng tsx: `npm run seed:content -w backend` biên dịch bằng tsc rồi chạy bản JS.
import { NestFactory } from '@nestjs/core';
import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import 'reflect-metadata';
import { runContentSeed } from './seed-demo-content';

function findEnv(): string {
  for (let dir = __dirname; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.env'))) return join(dir, '.env');
    if (dirname(dir) === dir) throw new Error('Không tìm thấy tệp .env (chép từ .env.example).');
  }
}

async function main() {
  config({ path: findEnv(), quiet: true });
  // NODE_ENV=test chỉ để tắt worker nền: tài liệu được nạp trực tiếp trong runContentSeed, không chạy hai lần.
  const env = loadEnv({ ...process.env, NODE_ENV: 'test' });
  const app = await NestFactory.create(AppModule.register(env), { logger: ['error', 'warn'] });
  await app.init();
  try {
    const t0 = Date.now();
    const r = await runContentSeed(app);
    console.log(
      r.skipped
        ? `Nội dung demo đã có sẵn, chỉ thêm ${r.community} bài Cộng đồng còn thiếu (chạy \`npm run demo:reset\` để đặt lại).`
        : `Seed nội dung xong trong ${Math.round((Date.now() - t0) / 1000)} giây: ${r.posts} bài, ${r.messages} tin nhắn, ${r.documents} tài liệu, ${r.listings} tin bán, ${r.events} sự kiện, ${r.groups} hội nhóm, ${r.community} bài Cộng đồng.`,
    );
  } finally {
    await app.close();
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
