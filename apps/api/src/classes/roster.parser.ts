import ExcelJS from 'exceljs';
import { AppError } from '../common/errors';
import { ROSTER_HEADERS, type RosterHeader } from './roster.template';

export interface RosterRow {
  /** Số dòng trong Excel (tiêu đề là dòng 1). */
  row: number;
  studentCode: string;
  name: string;
  email: string;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  lecturerEmail: string;
}

export interface RosterRowError {
  row: number;
  message: string;
}

export interface ParsedRoster {
  rows: RosterRow[];
  errors: RosterRowError[];
  /** Dòng bị lỗi nhưng còn đọc được email, mã môn, mã lớp: dùng để không rút nhầm sinh viên khỏi lớp. */
  invalid: { email: string; courseCode: string; sectionCode: string }[];
}

/** Một mã SV nhập kiểu số mà ngắn hơn độ dài này bị coi là đã mất số 0 đầu. */
const STUDENT_CODE_LENGTH = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ZERO_FORMAT = /^0+$/;

const clean = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const key = (s: string) => clean(s).toLowerCase();

function isZipFile(buf: Buffer): boolean {
  return buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

/** Mã SV luôn là chuỗi: ô text lấy nguyên văn, ô số chỉ chấp nhận khi có định dạng số 0 đầu hoặc đủ độ dài. */
function readStudentCode(cell: ExcelJS.Cell): { value: string } | { error: string } {
  const v = cell.value;
  if (typeof v === 'number') {
    if (!Number.isInteger(v) || v < 0) return { error: 'Mã SV không hợp lệ' };
    const digits = String(v);
    if (cell.numFmt && ZERO_FORMAT.test(cell.numFmt)) return { value: digits.padStart(cell.numFmt.length, '0') };
    if (digits.length < STUDENT_CODE_LENGTH) {
      return { error: 'Mã SV bị mất số 0 đầu, hãy định dạng cột Mã SV là Text' };
    }
    return { value: digits };
  }
  return { value: cell.text.trim() };
}

export async function parseRoster(file: Buffer): Promise<ParsedRoster> {
  if (!isZipFile(file)) throw new AppError(422, 'VALIDATION', 'Tệp phải là Excel định dạng .xlsx.');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(file as unknown as ExcelJS.Buffer);
  } catch {
    throw new AppError(422, 'VALIDATION', 'Không đọc được tệp. Hãy kiểm tra đó là tệp Excel .xlsx hợp lệ.');
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new AppError(422, 'VALIDATION', 'Tệp Excel không có trang tính nào.');

  const columns = new Map<RosterHeader, number>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const found = ROSTER_HEADERS.find((h) => key(h) === key(cell.text));
    if (found && !columns.has(found)) columns.set(found, col);
  });
  const missing = ROSTER_HEADERS.filter((h) => !columns.has(h));
  if (missing.length) throw new AppError(422, 'VALIDATION', `Tệp thiếu cột bắt buộc: ${missing.join(', ')}.`);

  const result: ParsedRoster = { rows: [], errors: [], invalid: [] };
  const text = (row: ExcelJS.Row, h: RosterHeader) => clean(row.getCell(columns.get(h)!).text);

  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const fields = {
      name: text(row, 'Họ tên'),
      email: text(row, 'Email').toLowerCase(),
      courseCode: text(row, 'Mã môn'),
      courseName: text(row, 'Tên môn'),
      sectionCode: text(row, 'Mã lớp'),
      lecturerEmail: text(row, 'Email GV').toLowerCase(),
    };
    const code = readStudentCode(row.getCell(columns.get('Mã SV')!));
    const studentCode = 'value' in code ? code.value : '';
    if (!studentCode && !('error' in code) && Object.values(fields).every((v) => !v)) return; // dòng trống

    const problems: string[] = [];
    if ('error' in code) problems.push(code.error);
    else if (!studentCode) problems.push('Thiếu Mã SV');
    if (!fields.name) problems.push('Thiếu Họ tên');
    if (!fields.email) problems.push('Thiếu Email');
    else if (!EMAIL.test(fields.email)) problems.push('Email không hợp lệ');
    if (!fields.courseCode) problems.push('Thiếu Mã môn');
    if (!fields.sectionCode) problems.push('Thiếu Mã lớp');
    if (!fields.lecturerEmail) problems.push('Thiếu Email GV');
    else if (!EMAIL.test(fields.lecturerEmail)) problems.push('Email GV không hợp lệ');

    if (problems.length) {
      result.errors.push({ row: rowNumber, message: problems.join('; ') });
      if (fields.email && fields.courseCode && fields.sectionCode) {
        result.invalid.push({ email: fields.email, courseCode: fields.courseCode, sectionCode: fields.sectionCode });
      }
      return;
    }
    result.rows.push({ row: rowNumber, studentCode, ...fields });
  });
  return result;
}
