export const SOCKET_EVENTS = {
  clientToServer: { messageSend: 'message:send', messageRead: 'message:read' },
  serverToClient: {
    messageNew: 'message:new',
    messageUpdated: 'message:updated',
    conversationRemoved: 'conversation:removed',
    conversationNew: 'conversation:new',
    notificationNew: 'notification:new',
  },
} as const;

/** Tên sự kiện nội bộ phía API (EventEmitter2). */
export const CHAT_EVENTS = {
  memberRemoved: 'chat.member.removed',
  memberAdded: 'chat.member.added',
  messageCreated: 'chat.message.created',
  messageHidden: 'chat.message.hidden',
  messageUpdated: 'chat.message.updated',
} as const;

/** Sự kiện nội bộ về vòng đời lớp (Việc 10 nghe `section.archived`). */
export const LIFECYCLE_EVENTS = {
  sectionArchived: 'section.archived',
} as const;

/** Sự kiện nội bộ về kho tài liệu (Việc 12 điểm uy tín, Việc 13 chỉ mục AI). */
export const DOCUMENT_EVENTS = {
  uploaded: 'document.uploaded',
  removed: 'document.removed',
  rated: 'document.rated',
} as const;

export interface DocumentEvent {
  documentId: string;
}

/** Sự kiện nội bộ của hỏi đáp môn học (Việc 12 điểm uy tín). `authorId` là tác giả câu trả lời được chọn. */
export const LEARNING_EVENTS = {
  answerAccepted: 'answer.accepted',
} as const;

export interface AnswerAcceptedEvent {
  answerId: string;
  authorId: string;
}

/** Sự kiện nội bộ của chợ (Việc 12 điểm uy tín). */
export const MARKET_EVENTS = {
  sellerReviewed: 'seller.reviewed',
} as const;

export interface SellerReviewedEvent {
  listingId: string;
  sellerId: string;
  stars: number;
}
