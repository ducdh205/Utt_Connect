export interface NotificationPayload {
  title: string;
  body: string;
  /** Đường dẫn trong ứng dụng, mở khi bấm thông báo. */
  url: string;
  [key: string]: unknown;
}

export interface NotificationDto {
  id: string;
  type: string;
  payload: NotificationPayload;
  readAt: string | null;
  createdAt: string;
}

export interface SectionArchivedEvent {
  sectionId: string;
}

export interface ReaderDto {
  id: string;
  name: string;
  studentCode: string | null;
}

/** `GET /conversations/:id/messages/:mid/reads`: chỉ giảng viên của lớp. */
export interface ReadersDto {
  read: ReaderDto[];
  unread: ReaderDto[];
}

/** Số ngày CLOSING trước khi tự lưu trữ. */
export const CLOSING_DAYS = 14;
/** Quá `semester.endDate` bao nhiêu ngày thì tự lưu trữ lớp chưa kết thúc. */
export const OVERDUE_ARCHIVE_DAYS = 30;
/** Nhắc giảng viên khi học kỳ còn ít hơn số ngày này. */
export const END_REMINDER_DAYS = 3;
