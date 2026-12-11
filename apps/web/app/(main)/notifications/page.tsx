'use client';

import { NotificationList } from '@/components/notifications/NotificationList';
import { Card } from '@/components/ui/Card';

export default function NotificationsPage() {
  return (
    <Card as="section" className="flex flex-col gap-2 p-2">
      <h1 className="px-2 pt-2 text-2xl font-bold text-brand">Thông báo</h1>
      <NotificationList />
    </Card>
  );
}
