import ExcelJS from 'exceljs';
import { ROSTER_HEADERS } from '../../models/roster.model';

/** Tệp mẫu: tiêu đề, một dòng ví dụ, cột Mã SV định dạng Text để không mất số 0 đầu. */
export async function buildRosterTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Danh sách');
  ws.columns = ROSTER_HEADERS.map((h) => ({ header: h, key: h, width: h === 'Họ tên' || h === 'Tên môn' ? 28 : 18 }));
  ws.getColumn(1).numFmt = '@';
  ws.getRow(1).font = { bold: true };
  ws.addRow({
    'Mã SV': '0123456789',
    'Họ tên': 'Nguyễn Văn An',
    Email: 'an.nv@demo.test',
    'Mã môn': 'INT1340',
    'Tên môn': 'Nhập môn công nghệ phần mềm',
    'Mã lớp': '01',
    'Email GV': 'gv1@demo.test',
  });
  ws.getCell('A2').numFmt = '@';
  return Buffer.from(await wb.xlsx.writeBuffer());
}
