import { buildRosterTemplate } from '../src/services/classes/roster.template';
/** Sinh tệp mẫu danh sách lớp: frontend/public/mau-danh-sach.xlsx (npm run template -w backend). */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

async function main() {
  const out = resolve(__dirname, '../../frontend/public/mau-danh-sach.xlsx');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await buildRosterTemplate());
  console.log('Đã ghi', out);
}

void main();
