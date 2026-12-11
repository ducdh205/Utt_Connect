'use client';

import { useQuery } from '@tanstack/react-query';
import type { NotificationDto, Page } from '@utt/shared';
import { apiFetch } from './api';

export type NotificationList = Page<NotificationDto> & { unreadCount: number };
export const notificationsKey = ['notifications'] as const;

/** Danh sách thông báo mới nhất và số chưa đọc; ChatProvider làm mới khi có `notification:new`. */
export function useNotifications() {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: () => apiFetch<NotificationList>('/notifications?limit=50'),
    staleTime: 30_000,
  });
}
