export const ROLES = ['STUDENT', 'LECTURER', 'MODERATOR', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

/** Kiểm duyệt viên hoặc quản trị viên. */
export const isStaff = (role: string | null | undefined): boolean => role === 'MODERATOR' || role === 'ADMIN';

export const POLICIES = ['EVERYONE', 'CLASSMATES', 'NOBODY'] as const;
export type Policy = (typeof POLICIES)[number];

/** LOCKED: quản trị khóa tài khoản, mọi phiên bị hủy và không đăng nhập lại được. */
export const USER_STATUSES = ['PENDING', 'ACTIVE', 'LOCKED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const SECTION_STATUSES = ['ACTIVE', 'CLOSING', 'ARCHIVED'] as const;
export type SectionStatus = (typeof SECTION_STATUSES)[number];

export const CONVERSATION_TYPES = ['DIRECT', 'GROUP', 'SECTION', 'ANNOUNCEMENT', 'ASSIGNMENT'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

/** Cảm xúc thả vào bài viết, theo thứ tự hiện trên thanh chọn. */
export const REACTION_KINDS = ['LIKE', 'LOVE', 'HAHA', 'WOW', 'SAD', 'ANGRY'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];
export const REACTION_LABELS: Record<ReactionKind, string> = { LIKE: 'Thích', LOVE: 'Yêu thích', HAHA: 'Haha', WOW: 'Wow', SAD: 'Buồn', ANGRY: 'Phẫn nộ' };
export const REACTION_EMOJI: Record<ReactionKind, string> = { LIKE: '👍', LOVE: '❤️', HAHA: '😆', WOW: '😮', SAD: '😢', ANGRY: '😠' };

export const TOPICS = ['STUDY', 'LIFE', 'QA', 'EVENT', 'OTHER'] as const;
export type Topic = (typeof TOPICS)[number];

/** Nhãn hiển thị của chủ đề bảng tin. */
export const TOPIC_LABELS: Record<Topic, string> = {
  STUDY: 'Học tập',
  LIFE: 'Đời sống',
  QA: 'Hỏi đáp',
  EVENT: 'Sự kiện',
  OTHER: 'Khác',
};

export const PAGE_KINDS = ['DEPARTMENT', 'OFFICE', 'CLUB'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export const PAGE_KIND_LABELS: Record<PageKind, string> = {
  DEPARTMENT: 'Khoa',
  OFFICE: 'Phòng ban',
  CLUB: 'Câu lạc bộ',
};
