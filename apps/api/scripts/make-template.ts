/** Sinh tệp mẫu danh sách lớp: apps/web/public/mau-danh-sach.xlsx (npm run template -w apps/api). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildRosterTemplate } from '../src/classes/roster.template';

async function main() {
  const out = resolve(__dirname, '../../web/public/mau-danh-sach.xlsx');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await buildRosterTemplate());
  console.log('Đã ghi', out);
}

void main();
