/** Cổng quan hệ lớp học. ClassesService (module classes) là bản cài đặt. */
export const SECTION_RELATIONS = Symbol('SECTION_RELATIONS');

export interface SectionRelations {
  /**
   * true nếu a và b cùng là thành viên ACTIVE của một lớp học phần, HOẶC một người là giảng viên
   * của lớp đó và người kia là thành viên ACTIVE. Quy tắc CLASSMATES (nhắn tin, xem hồ sơ) dựa vào hàm này.
   */
  sharesSection(a: string, b: string): Promise<boolean>;
  /** Giảng viên luôn nhắn được cho sinh viên lớp mình đang dạy, bất kể messagePolicy. */
  teachesStudent(lecturerId: string, studentId: string): Promise<boolean>;
}
