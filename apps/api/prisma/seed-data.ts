export const DEPARTMENTS = [
  { code: 'CNTT', name: 'Khoa Công nghệ thông tin' },
  { code: 'KT', name: 'Khoa Kinh tế - Vận tải' },
];

export const COURSES = [
  { code: 'INT1340', name: 'Nhập môn công nghệ phần mềm', dept: 'CNTT' },
  { code: 'INT1306', name: 'Cấu trúc dữ liệu và giải thuật', dept: 'CNTT' },
  { code: 'INT1319', name: 'Cơ sở dữ liệu', dept: 'CNTT' },
  { code: 'KTE1101', name: 'Kinh tế vi mô', dept: 'KT' },
  { code: 'KTE1205', name: 'Quản trị logistics', dept: 'KT' },
  { code: 'MAT1101', name: 'Giải tích 1', dept: 'CNTT' },
];

export const SEMESTER = {
  name: 'Học kỳ 1 năm học 2026-2027',
  startDate: new Date('2026-09-01T00:00:00Z'),
  endDate: new Date('2027-01-15T00:00:00Z'),
};

/** 8 lớp: mã môn, mã lớp, giảng viên (số thứ tự gvN). Lớp đầu do gv1 dạy. */
export const SECTIONS = [
  { course: 'INT1340', code: '01', lecturer: 1 },
  { course: 'INT1340', code: '02', lecturer: 2 },
  { course: 'INT1306', code: '01', lecturer: 3 },
  { course: 'INT1319', code: '01', lecturer: 4 },
  { course: 'KTE1101', code: '01', lecturer: 5 },
  { course: 'KTE1205', code: '01', lecturer: 1 },
  { course: 'MAT1101', code: '01', lecturer: 2 },
  { course: 'MAT1101', code: '02', lecturer: 3 },
];

export const LECTURER_COUNT = 5;
export const STUDENT_COUNT = 120;

/** Họ, đệm, tên tiếng Việt để ghép tên giả theo thứ tự Họ Đệm Tên. */
export const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý'];
export const DEM = ['Văn', 'Thị', 'Hữu', 'Minh', 'Quốc', 'Ngọc', 'Thanh', 'Đức', 'Xuân', 'Hoài', 'Gia', 'Anh', 'Bảo', 'Khánh', 'Thu', 'Kim'];
export const TEN = [
  'An', 'Bình', 'Chi', 'Dũng', 'Đạt', 'Giang', 'Hà', 'Hải', 'Hiếu', 'Hùng', 'Khoa', 'Lan', 'Linh', 'Long', 'Mai', 'Nam',
  'Ngân', 'Nhung', 'Phong', 'Phúc', 'Quân', 'Quỳnh', 'Sơn', 'Tâm', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Đào', 'Hương', 'Lộc',
];
