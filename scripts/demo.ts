// Đóng gói demo cho người dùng thử (bản build production, không có HMR hay màn lỗi của chế độ dev).
//   npm run demo         dựng Docker, migrate reset, seed, seed nội dung, build API và web, rồi chạy bản build
//   npm run demo:serve   chỉ build lại API và web rồi chạy (giữ dữ liệu); dùng sau khi sửa mã
//   npm run demo:reset   chỉ đặt lại dữ liệu (xóa bảng và khóa Redis của ứng dụng, seed lại); API và web đang chạy thì cứ để nguyên
// Phát triển thì dùng `npm run dev` (next dev + nest --watch), không dùng cho người dùng thử.
// Chạy trong WSL tại thư mục gốc repo. Giữ cửa sổ terminal WSL mở khi demo đang chạy (WSL ngủ khi không còn phiên nào).
import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '..');
const arg = process.argv[2];
const mode = arg === 'reset' ? 'reset' : arg === 'serve' ? 'serve' : 'up';

const run = (cmd: string, env?: NodeJS.ProcessEnv) => {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: 'inherit', cwd: ROOT, env: env ?? process.env });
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
 UTT Connect đang chạy (bản build production): ${origin}
 Tài khoản demo (đăng nhập bằng email và mã truy cập đặt trong .env):
   sv1..sv120@demo.test, gv1..gv5@demo.test   mã DEMO_PASSCODE
   admin@demo.test, mod@demo.test             mã DEMO_STAFF_PASSCODE
 Mở tunnel công khai: npm run tunnel (đổi mã truy cập trong .env và đặt APP_ORIGIN trước, xem docs/van-hanh.md)
 Đặt lại dữ liệu:     npm run demo:reset
 Sửa mã xong:         Ctrl+C rồi npm run demo:serve (build lại, giữ dữ liệu)
 Giữ cửa sổ WSL này mở. Nhấn Ctrl+C để dừng.
=============================================================`);
}

function seedAll() {
  step('Đặt lại dữ liệu');
  run('npm run reset-data -w backend');
  step('Seed người dùng, môn, lớp');
  run('npm run seed -w backend');
  step('Seed nội dung (bài viết, tin nhắn, tài liệu, tin bán, bài Cộng đồng, trang CLB)');
  run('npm run seed:content -w backend');
}

/** Build API (nest build → backend/dist) và web (next build → frontend/.next), rồi chạy bản build sau Caddy. */
async function buildAndServe(env: Record<string, string>, t0: number) {
  const childEnv = { ...process.env, ...env };
  step('Build API và web (bản production)');
  run('npm run build:shared', childEnv);
  run('npm run build -w backend', childEnv);
  // API giữ NODE_ENV của .env (development, cần cho DEMO_MODE); web build/start luôn ở production.
  run('npm run build -w frontend', { ...childEnv, NODE_ENV: 'production' });
  console.log(`\nBuild xong sau ${Math.round((Date.now() - t0) / 1000)} giây. Đang chạy API và web...`);

  const serve = spawn(
    'npx',
    ['concurrently', '-n', 'api,web', '-c', 'blue,magenta', '"npm run start -w backend"', '"NODE_ENV=production npm run start -w frontend"'],
    { cwd: ROOT, stdio: 'inherit', shell: true, env: childEnv },
  );
  const stop = () => serve.kill('SIGINT');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const port = env.PROXY_PORT || '8080';
  void waitFor(`http://localhost:${port}/api/health`, 5 * 60_000).then(async (ok) => {
    if (ok && (await waitFor(`http://localhost:${port}/login`, 60_000))) banner(env);
    else console.error('API hoặc web chưa lên sau vài phút, xem log phía trên.');
  });
  await new Promise<void>((done) => serve.on('exit', () => done()));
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
  if (mode === 'serve') {
    run('docker compose up -d --wait');
    run('npm run prisma:generate -w backend');
    await buildAndServe(env, t0);
    return;
  }

  step('Dựng hạ tầng (Postgres, Redis, MinIO, Caddy)');
  run('docker compose up -d --wait');
  step('Chuẩn bị mã');
  run('npm run build:shared');
  run('npm run prisma:generate -w backend');
  step('Migrate reset');
  run('npm exec -w backend -- prisma migrate reset --force --skip-seed');
  seedAll();
  await buildAndServe(env, t0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
