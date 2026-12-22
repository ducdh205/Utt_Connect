/** Tên cột bắt buộc của tệp danh sách lớp, đúng thứ tự trong tệp mẫu. */
export const ROSTER_HEADERS = ['Mã SV', 'Họ tên', 'Email', 'Mã môn', 'Tên môn', 'Mã lớp', 'Email GV'] as const;
export type RosterHeader = (typeof ROSTER_HEADERS)[number];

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
  invalid: Pick<RosterRow, 'email' | 'courseCode' | 'sectionCode'>[];
}

export interface RosterRemoval {
  userId: string;
  sectionId: string;
}

export interface RosterPreview {
  importId: string;
  added: RosterRow[];
  removed: RosterRemoval[];
  errors: RosterRowError[];
  sections: {
    courseCode: string;
    courseName: string;
    code: string;
    lecturerEmail: string;
    studentCount: number;
    isNew: boolean;
  }[];
  removedDetails: (RosterRemoval & {
    name: string;
    studentCode: string | null;
    courseCode: string;
    sectionCode: string;
  })[];
}

/** Nội dung lưu trong RosterImport.diff: bản xem trước cộng các dòng hợp lệ để áp dụng. */
export interface RosterDiff extends Omit<RosterPreview, 'importId'> {
  semesterId: string;
  rows: RosterRow[];
}

/** Khóa của một lớp trong tệp: mã môn và mã lớp. */
export const sectionKey = (r: { courseCode: string; sectionCode: string }) => `${r.courseCode}\u0000${r.sectionCode}`;

/** Phát sau khi áp dụng danh sách lớp, để đồng bộ thành viên hội thoại của lớp. */
export const ROSTER_APPLIED = 'roster.applied';
export interface RosterAppliedEvent {
  importId: string;
  sectionIds: string[];
  removed: RosterRemoval[];
}
