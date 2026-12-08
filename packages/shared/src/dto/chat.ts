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
  sender: { id: string; name: string };
  body: string;
  replyToId: string | null;
  attachments: AttachmentDto[];
  createdAt: string;
  pinnedAt: string | null;
}

export interface ConversationDto {
  id: string;
  type: ConversationType;
  sectionId: string | null;
  /** DIRECT: tên người kia; còn lại: tiêu đề hội thoại. */
  title: string;
  /** Chỉ DIRECT. */
  peer: { id: string; name: string } | null;
  lastMessage: MessageDto | null;
  unreadCount: number;
  createdAt: string;
}

export interface PersonDto {
  id: string;
  name: string;
  role: Role;
  studentCode: string | null;
  department: string | null;
}

/** Sự kiện nội bộ (EventEmitter2), không phải sự kiện socket. */
export interface ChatMemberRemovedEvent {
  conversationId: string;
  userId: string;
}

export interface ChatMessageCreatedEvent {
  message: MessageDto;
}

/**
 * Khoảng gối của `GET /conversations/:id/messages?after=<id>`: server trả các tin có
 * createdAt >= (createdAt của tin mốc - SYNC_OVERLAP_MS), trừ chính tin mốc, tăng dần theo (createdAt, id).
 * Có thể gồm tin client đã có (client tự khử trùng theo id); bù cho tin có createdAt sớm hơn nhưng commit muộn hơn tin mốc.
 */
export const SYNC_OVERLAP_MS = 5000;
