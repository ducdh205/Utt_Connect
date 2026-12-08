// Đóng gói demo.
//   npm run demo        dựng Docker, migrate reset, seed, seed nội dung, rồi chạy API và web
//   npm run demo:reset  chỉ đặt lại dữ liệu (xóa bảng + Redis, seed lại); API và web đang chạy thì cứ để nguyên
// Chạy trong WSL tại thư mục gốc repo. Giữ cửa sổ terminal WSL mở khi demo đang chạy (WSL ngủ khi không còn phiên nào).
import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const mode = process.argv[2] === 'reset' ? 'reset' : 'up';

const run = (cmd: string) => {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: 'inherit', cwd: ROOT });
};
const step = (title: string) => console.log(`\n=== ${title} ===`);

function loadEnv(): Record<string, string> {
  const file = resolve(ROOT, '.env');
  if (!existsSync(file)) {
    console.error('Chưa có tệp .env. Chạy: cp .env.example .env');
    process.exit(1);
  }
  const env: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

async function waitFor(url: string, timeoutMs: number): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {
      /* chưa lên */
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

function banner(env: Record<string, string>) {
  const origin = env.APP_ORIGIN || `http://localhost:${env.PROXY_PORT || 8080}`;
  console.log(`
=============================================================
 UTT Connect đang chạy: ${origin}
 Tài khoản demo (đăng nhập bằng email và mã truy cập trong .env):
   sv1..sv120@demo.test, gv1..gv5@demo.test   mã DEMO_PASSCODE
   admin@demo.test, mod@demo.test             mã DEMO_STAFF_PASSCODE
 Mở tunnel công khai: npm run tunnel (nhớ đặt APP_ORIGIN, xem README)
 Đặt lại dữ liệu:     npm run demo:reset
 Giữ cửa sổ WSL này mở. Nhấn Ctrl+C để dừng.
=============================================================`);
}

function seedAll() {
  step('Đặt lại dữ liệu');
  run('npm run reset-data -w apps/api');
  step('Seed người dùng, môn, lớp');
  run('npm run seed -w apps/api');
  step('Seed nội dung (bài viết, tin nhắn, tài liệu, tin bán, trang CLB)');
  run('npm run seed:content -w apps/api');
}

async function main() {
  const t0 = Date.now();
  const env = loadEnv();
  if (mode === 'reset') {
    run('docker compose up -d --wait');
    seedAll();
    console.log(`\nĐã đặt lại dữ liệu demo trong ${Math.round((Date.now() - t0) / 1000)} giây.`);
    return;
  }

  step('Dựng hạ tầng (Postgres, Redis, MinIO, Caddy)');
  run('docker compose up -d --wait');
  step('Chuẩn bị mã');
  run('npm run build:shared');
  run('npm run prisma:generate -w apps/api');
  step('Migrate reset');
  run('npx prisma migrate reset --force --skip-seed --config apps/api/prisma.config.ts');
  seedAll();
  console.log(`\nChuẩn bị xong sau ${Math.round((Date.now() - t0) / 1000)} giây. Đang chạy API và web...`);

  const dev = spawn('npm', ['run', 'dev'], { cwd: ROOT, stdio: 'inherit', shell: true });
  const stop = () => dev.kill('SIGINT');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const port = env.PROXY_PORT || '8080';
  void waitFor(`http://localhost:${port}/api/health`, 10 * 60_000).then((ok) => {
    if (ok) banner(env);
    else console.error('API chưa lên sau 10 phút, xem log phía trên.');
  });
  await new Promise<void>((done) => dev.on('exit', () => done()));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
