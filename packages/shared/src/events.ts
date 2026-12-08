export const SOCKET_EVENTS = {
  clientToServer: { messageSend: 'message:send', messageRead: 'message:read' },
  serverToClient: {
    messageNew: 'message:new',
    messageUpdated: 'message:updated',
    conversationRemoved: 'conversation:removed',
    notificationNew: 'notification:new',
  },
} as const;
