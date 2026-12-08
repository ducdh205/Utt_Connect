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
} as const;

/** Sự kiện nội bộ về vòng đời lớp (Việc 10 nghe `section.archived`). */
export const LIFECYCLE_EVENTS = {
  sectionArchived: 'section.archived',
} as const;
