/** Cổng quan hệ lớp học. Việc 3 thay bản mặc định bằng ClassesService. */
export const SECTION_RELATIONS = Symbol('SECTION_RELATIONS');

export interface SectionRelations {
  sharesSection(a: string, b: string): Promise<boolean>;
  teachesStudent(lecturerId: string, studentId: string): Promise<boolean>;
}

export class DefaultSectionRelations implements SectionRelations {
  async sharesSection(): Promise<boolean> {
    return false;
  }
  async teachesStudent(): Promise<boolean> {
    return false;
  }
}
