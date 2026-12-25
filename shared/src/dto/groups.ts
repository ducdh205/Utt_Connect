import type { PostAuthorDto, PostImageDto } from './feed';

/** Hội nhóm do người dùng tự lập. Nhóm bài tập trong lớp là thứ khác, nằm ở `class-tools`. */
export const GROUP_VISIBILITIES = ['PUBLIC', 'PRIVATE', 'SECRET'] as const;
export type GroupVisibility = (typeof GROUP_VISIBILITIES)[number];

export const GROUP_VISIBILITY_LABELS: Record<GroupVisibility, string> = {
  PUBLIC: 'Công khai',
  PRIVATE: 'Riêng tư',
  SECRET: 'Ẩn',
};
export const GROUP_VISIBILITY_HINTS: Record<GroupVisibility, string> = {
  PUBLIC: 'Ai cũng xem được bài và vào được ngay.',
  PRIVATE: 'Ai cũng tìm thấy nhóm, nhưng phải được duyệt mới vào và xem được bài.',
  SECRET: 'Chỉ người được mời mới biết có nhóm này.',
};

export const GROUP_ROLES = ['LEADER', 'DEPUTY', 'MEMBER'] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];
export const GROUP_ROLE_LABELS: Record<GroupRole, string> = {
  LEADER: 'Trưởng nhóm',
  DEPUTY: 'Phó nhóm',
  MEMBER: 'Thành viên',
};

/** Bài mới và bản sửa của thành viên này có phải chờ duyệt không. Người ngoài nhóm không đăng, không sửa được nên không xét. */
export const needsApproval = (approvePosts: boolean, role: GroupRole | null | undefined): boolean =>
  approvePosts && role === 'MEMBER';

export const GROUP_MEMBER_STATUSES = ['ACTIVE', 'REQUESTED', 'INVITED', 'BANNED'] as const;
export type GroupMemberStatus = (typeof GROUP_MEMBER_STATUSES)[number];

/** Mức nhận thông báo của một hội nhóm. */
export const GROUP_NOTIFY_LEVELS = ['ALL', 'RELATED', 'OFF'] as const;
export type GroupNotifyLevel = (typeof GROUP_NOTIFY_LEVELS)[number];
export const GROUP_NOTIFY_LEVEL_LABELS: Record<GroupNotifyLevel, string> = {
  ALL: 'Mọi bài mới',
  RELATED: 'Việc liên quan đến bạn',
  OFF: 'Tắt',
};

/** Tên nhóm đúng như khi hiện trên màn hình: khoảng trắng liền nhau tính là một. Dùng khi lưu và khi so tên để giải tán. */
export const cleanGroupName = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim();

export const GROUP_NAME_MAX = 100;
export const GROUP_DESCRIPTION_MAX = 1000;
export const GROUP_RULES_MAX = 3000;
export const GROUP_PINS_MAX = 3;

export interface SocialGroupRefDto {
  id: string;
  name: string;
  visibility: GroupVisibility;
}

export interface SocialGroupDto extends SocialGroupRefDto {
  description: string;
  rules: string;
  /** Bài của thành viên thường phải chờ trưởng hoặc phó nhóm duyệt. */
  approvePosts: boolean;
  coverUrl: string | null;
  memberCount: number;
  /** null: người ngoài. */
  myStatus: GroupMemberStatus | null;
  /** Chỉ có khi đang là thành viên. */
  myRole: GroupRole | null;
  /** Chỉ có khi đang là thành viên. */
  myNotify: GroupNotifyLevel | null;
  /** Xem được bài, ảnh và danh sách thành viên. */
  canViewContent: boolean;
  /** Số việc đang chờ; luôn bằng 0 với người không quản lý nhóm. */
  pendingMembers: number;
  pendingPosts: number;
  createdAt: string;
}

export interface SocialGroupMemberDto {
  user: PostAuthorDto;
  role: GroupRole;
  status: GroupMemberStatus;
  joinedAt: string | null;
}

export interface GroupImageDto extends PostImageDto {
  postId: string;
}
