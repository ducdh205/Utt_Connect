import ExcelJS from 'exceljs';
import { ROSTER_HEADERS } from '../../src/classes/roster.template';

export interface XlsxOptions {
  /** Bỏ hẳn một cột (theo tên tiêu đề). */
  omitColumn?: string;
  /** Ghi Mã SV thành ô số (mất số 0 đầu như khi Excel tự đổi kiểu). */
  numericCodes?: boolean;
  /** Định dạng số áp cho ô Mã SV (chỉ có tác dụng khi numericCodes). */
  numFmt?: string;
}

/** Dựng tệp .xlsx thật từ các dòng, khóa là tên cột. Dòng 1 là tiêu đề, dữ liệu bắt đầu ở dòng 2. */
export async function xlsx(rows: Record<string, string | number>[], opts: XlsxOptions = {}): Promise<Buffer> {
  const headers = ROSTER_HEADERS.filter((h) => h !== opts.omitColumn);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh sách');
  ws.addRow(headers);
  for (const r of rows) {
    ws.addRow(headers.map((h) => (h === 'Mã SV' && opts.numericCodes ? Number(r[h]) : (r[h] ?? ''))));
  }
  if (opts.numericCodes && opts.numFmt) {
    const col = headers.indexOf('Mã SV') + 1;
    for (let i = 2; i <= rows.length + 1; i++) ws.getRow(i).getCell(col).numFmt = opts.numFmt;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
