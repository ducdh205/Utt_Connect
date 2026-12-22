import type { ConversationType, Role } from '../enums';

export interface AttachmentDto {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  clientId: string;
  sender: { id: string; name: string; avatarUrl?: string | null };
  body: string;
  replyToId: string | null;
  attachments: AttachmentDto[];
  createdAt: string;
  pinnedAt: string | null;
  /** Lần người gửi sửa gần nhất; null nếu chưa sửa. */
  editedAt: string | null;
  /** Có (true) khi tin được chuyển tiếp từ hội thoại khác. */
  forwarded?: true;
  /** Có khi tin là một bình chọn; lấy chi tiết bằng GET /polls/:id. */
  pollId?: string;
}

export interface ConversationDto {
  id: string;
  type: ConversationType;
  sectionId: string | null;
  /** DIRECT: tên người kia; còn lại: tiêu đề hội thoại. */
  title: string;
  /** Chỉ DIRECT. */
  peer: { id: string; name: string; avatarUrl?: string | null } | null;
  lastMessage: MessageDto | null;
  unreadCount: number;
  /** Người dùng này không gửi được ở đây: lớp ARCHIVED, hoặc kênh ANNOUNCEMENT mà họ không phải giảng viên. */
  readOnly: boolean;
  /** Người dùng này ghim được tin ở đây (giảng viên hoặc lớp trưởng của lớp sở hữu hội thoại). */
  canPin: boolean;
  /** Trạng thái lớp (hội thoại SECTION/ANNOUNCEMENT), null với hội thoại khác. */
  sectionStatus: 'ACTIVE' | 'CLOSING' | 'ARCHIVED' | null;
  createdAt: string;
}

export interface PersonDto {
  id: string;
  name: string;
  role: Role;
  studentCode: string | null;
  department: string | null;
  avatarUrl?: string | null;
}

/** Sự kiện nội bộ (EventEmitter2), không phải sự kiện socket. */
export interface ChatMemberRemovedEvent {
  conversationId: string;
  userId: string;
}

export interface ChatMemberAddedEvent {
  conversationId: string;
  userId: string;
}

export interface ChatMessageCreatedEvent {
  message: MessageDto;
}

/**
 * Hợp đồng của `GET /conversations/:id/messages?after=...` (lấy lại tin bị lỡ). `items` luôn tăng dần theo (createdAt, id).
 *
 * 1. `after=<id tin>` (mốc của client): items = tiền tố gối rồi tới tin mới.
 *    - Tiền tố gối: tối đa 200 tin có createdAt trong [mốc - SYNC_OVERLAP_MS, mốc], trừ chính tin mốc, KHÔNG tính vào `limit`.
 *      Có thể là tin client đã có: client PHẢI khử trùng theo id.
 *    - Tin mới: tối đa `limit` tin nằm sau mốc theo (createdAt, id).
 * 2. `after=<nextCursor>` (chuỗi mờ, đừng tự phân tích): chỉ gồm tối đa `limit` tin nằm sau vị trí đó, KHÔNG có gối.
 *
 * `nextCursor` là chuỗi mờ trỏ tới tin mới nhất trong phần tin mới; null khi không còn tin nào nằm sau phần đã trả.
 * Client lặp lại với `after=nextCursor` cho tới khi null.
 */
export const SYNC_OVERLAP_MS = 5000;

/** Mỗi lần chuyển tiếp tối đa bấy nhiêu hội thoại. */
export const FORWARD_TARGETS_MAX = 5;
