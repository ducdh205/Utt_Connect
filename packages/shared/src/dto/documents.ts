export type DocumentVisibility = 'SECTION' | 'COURSE';

export interface DocumentDto {
  id: string;
  title: string;
  mime: string;
  size: number;
  visibility: DocumentVisibility;
  sectionId: string | null;
  courseId: string;
  uploader: { id: string; name: string };
  createdAt: string;
  avgStars: number | null;
  ratingCount: number;
  myStars: number | null;
  /** Người xem được gỡ tài liệu này (cùng quy tắc với removeDocument). */
  canRemove: boolean;
  /** Người xem được đổi phạm vi chia sẻ (giảng viên của lớp, hoặc của môn nếu không gắn lớp). */
  canChangeVisibility: boolean;
}

export interface CourseBriefDto {
  id: string;
  code: string;
  name: string;
}
