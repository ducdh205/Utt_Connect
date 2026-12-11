// Biên dịch (chỉ khi mã nguồn mới hơn bản đã biên dịch) rồi chạy seed nội dung demo.
// Cần tsc vì Nest dùng metadata của decorator mà tsx không phát ra. Bỏ qua tsc khi không có gì đổi để demo:reset nhanh.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'dist-seed/prisma/seed-content-cli.js');

function newest(dir, acc = { t: 0 }) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) newest(p, acc);
    else if (/\.(ts|json|prisma)$/.test(e.name)) acc.t = Math.max(acc.t, statSync(p).mtimeMs);
  }
  return acc.t;
}

const sources = Math.max(newest(join(root, 'src')), newest(join(root, 'prisma')), statSync(join(root, 'tsconfig.seed.json')).mtimeMs);
if (!existsSync(entry) || statSync(entry).mtimeMs < sources) {
  console.log('Biên dịch seed nội dung (tsc)...');
  const r = spawnSync('npx', ['tsc', '-p', 'tsconfig.seed.json'], { cwd: root, stdio: 'inherit', shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
const run = spawnSync(process.execPath, [entry], { cwd: root, stdio: 'inherit' });
process.exit(run.status ?? 1);
