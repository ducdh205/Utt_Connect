import type { MessageDto } from './chat';
import type { PostImageDto } from './feed';

export const REPORT_TARGET_TYPES = ['POST', 'COMMENT', 'MESSAGE', 'USER', 'LISTING', 'DOCUMENT', 'STUDY_POST', 'CLASSIFIED', 'QUESTION', 'ANSWER', 'COURSE_REVIEW', 'GROUP'] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const RESTRICTION_FEATURES = ['POST', 'CHAT', 'SELL'] as const;
export type RestrictionFeature = (typeof RESTRICTION_FEATURES)[number];

export const RESTRICTION_LABELS: Record<RestrictionFeature, string> = {
  POST: 'đăng bài',
  CHAT: 'nhắn tin',
  SELL: 'bán hàng',
};

export const REPORT_REASON_MAX = 500;

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface ReportTargetPreview {
  /** Đoạn trích nội dung bị báo cáo; vẫn giữ nguyên văn khi đã bị ẩn để người điều hành xem lại làm bằng chứng. */
  summary: string;
  authorId: string | null;
  authorName: string | null;
  /** Nội dung đang bị ẩn hoặc gỡ. */
  hidden?: boolean;
  /** Ảnh của bài Cộng đồng; người điều hành xem được kể cả khi bài đang ẩn. */
  photos?: PostImageDto[];
}

/** Hạn chế còn hiệu lực của một người dùng. */
export interface RestrictionDto {
  id: string;
  userId: string;
  userName: string;
  feature: RestrictionFeature;
  until: string;
  createdAt: string;
}

/** Hạn chế còn hiệu lực của chính mình (`GET /me/restrictions`), mỗi tính năng một dòng tới ngày hết hạn xa nhất. */
export interface MyRestrictionDto {
  feature: RestrictionFeature;
  until: string;
}

/** Người dùng trong trang quản trị: đủ thông tin để nhận diện và xử lý (email, trạng thái). */
export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  studentCode: string | null;
  department: string | null;
  createdAt: string;
}

export interface ReportDto {
  id: string;
  createdAt: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  status: ReportStatus;
  reporter: { id: string; name: string };
  target: ReportTargetPreview;
  resolvedAt: string | null;
  note: string | null;
}

export interface ReportContextDto {
  message: MessageDto;
  before: MessageDto[];
}

export interface BlockedUserDto {
  userId: string;
  name: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface AdminStatsDto {
  weeklyActiveUsers: number;
  sections: number;
  pendingReports: number;
}

export interface AuditLogDto {
  id: string;
  createdAt: string;
  actor: { id: string; name: string };
  action: string;
  targetType: string;
  targetId: string;
  meta: Record<string, unknown> | null;
}

export interface PendingUserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

/** Sự kiện nội bộ: một tin nhắn bị kiểm duyệt ẩn; gateway phát `message:updated`. */
export interface MessageHiddenEvent {
  conversationId: string;
  messageId: string;
}

/** Sự kiện socket `message:updated`: tin bị ẩn, được ghim/bỏ ghim, hoặc bình chọn có phiếu mới. */
export interface MessageUpdatedPayload {
  id: string;
  conversationId: string;
  hidden?: true;
  pinnedAt?: string | null;
  pollId?: string;
  /** Người gửi sửa tin: nội dung mới. */
  body?: string;
  editedAt?: string;
}
