/**
 * Sinh e2e/fixtures/roster.xlsx từ dữ liệu seed: 8 lớp, sinh viên sv1..sv120 (email @demo.test) xếp lớp
 * đúng như seed, nên tải lên không làm đổi dữ liệu mà vẫn cho ra 8 lớp. Chạy: npm run e2e-roster -w apps/api.
 */
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { COURSES, SECTIONS, STUDENT_COUNT } from '../prisma/seed-data';
import { ROSTER_HEADERS } from '../src/classes/roster.template';

async function main() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh sách');
  ws.addRow([...ROSTER_HEADERS]);
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const wanted = new Set<number>([(i - 1) % SECTIONS.length]);
    if (i <= 40) wanted.add(0);
    for (const idx of [...wanted].sort()) {
      const s = SECTIONS[idx];
      const course = COURSES.find((c) => c.code === s.course)!;
      ws.addRow([
        `22${String(i).padStart(5, '0')}`,
        `Sinh viên ${i}`,
        `sv${i}@demo.test`,
        s.course,
        course.name,
        s.code,
        `gv${s.lecturer}@demo.test`,
      ]);
    }
  }
  const out = resolve(__dirname, '../../../e2e/fixtures/roster.xlsx');
  mkdirSync(dirname(out), { recursive: true });
  await wb.xlsx.writeFile(out);
  console.log('Đã ghi', out);
}

void main();
