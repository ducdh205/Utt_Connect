export const SOCKET_EVENTS = {
  clientToServer: { messageSend: 'message:send', messageRead: 'message:read' },
  serverToClient: {
    messageNew: 'message:new',
    messageUpdated: 'message:updated',
    conversationRemoved: 'conversation:removed',
    notificationNew: 'notification:new',
  },
} as const;

/** Tên sự kiện nội bộ phía API (EventEmitter2). */
export const CHAT_EVENTS = {
  memberRemoved: 'chat.member.removed',
  messageCreated: 'chat.message.created',
} as const;
