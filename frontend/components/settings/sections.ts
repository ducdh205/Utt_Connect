import { Ban, Bell, LockKeyhole, MonitorSmartphone, Palette, UserRound, type LucideIcon } from 'lucide-react';

/** Các mục của Cài đặt, theo thứ tự trong danh sách. */
export const SECTIONS = [
  { slug: 'account', label: 'Tài khoản', icon: UserRound },
  { slug: 'privacy', label: 'Riêng tư', icon: LockKeyhole },
  { slug: 'notifications', label: 'Thông báo', icon: Bell },
  { slug: 'appearance', label: 'Giao diện', icon: Palette },
  { slug: 'devices', label: 'Thiết bị đăng nhập', icon: MonitorSmartphone },
  { slug: 'blocked', label: 'Người đã chặn', icon: Ban },
] as const satisfies readonly { slug: string; label: string; icon: LucideIcon }[];
export type SectionSlug = (typeof SECTIONS)[number]['slug'];
