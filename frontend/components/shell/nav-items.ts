import {
  Bell,
  CalendarDays,
  GraduationCap,
  Handshake,
  Home,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Search,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { isStaff } from '@utt/shared';

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Thanh dưới trên điện thoại (6 mục). "Menu" mở trang lối tắt, hồ sơ, cài đặt, đăng xuất. */
export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Bảng tin', icon: Home },
  { href: '/chat', label: 'Tin nhắn', icon: MessageCircle },
  { href: '/classes', label: 'Lớp học', icon: GraduationCap },
  { href: '/calendar', label: 'Lịch', icon: CalendarDays },
  { href: '/market', label: 'Chợ', icon: ShoppingBag },
  { href: '/menu', label: 'Menu', icon: Menu },
];

/** Tab biểu tượng ở giữa thanh trên (máy tính). */
export const TOP_TABS: NavItem[] = [
  { href: '/', label: 'Bảng tin', icon: Home },
  { href: '/classes', label: 'Lớp học', icon: GraduationCap },
  { href: '/market', label: 'Chợ', icon: ShoppingBag },
  { href: '/groups', label: 'Hội nhóm', icon: Users },
  { href: '/community', label: 'Cộng đồng', icon: Handshake },
  { href: '/calendar', label: 'Lịch', icon: CalendarDays },
];

/** Lối tắt ở cột trái và trang Menu. */
export const SHORTCUTS: NavItem[] = [
  { href: '/chat', label: 'Tin nhắn', icon: MessageCircle },
  { href: '/classes', label: 'Lớp học', icon: GraduationCap },
  { href: '/groups', label: 'Hội nhóm', icon: Users },
  { href: '/community', label: 'Cộng đồng', icon: Handshake },
  { href: '/calendar', label: 'Lịch', icon: CalendarDays },
  { href: '/market', label: 'Chợ', icon: ShoppingBag },
  { href: '/notifications', label: 'Thông báo', icon: Bell },
  { href: '/search', label: 'Tìm kiếm', icon: Search },
  { href: '/settings', label: 'Cài đặt', icon: Settings },
];

export function staffShortcuts(role: string | undefined): NavItem[] {
  const out: NavItem[] = [];
  if (isStaff(role)) out.push({ href: '/moderation', label: 'Kiểm duyệt', icon: ShieldCheck });
  if (role === 'ADMIN') out.push({ href: '/admin', label: 'Quản trị', icon: Wrench });
  return out;
}

export function isActive(pathname: string, href: string): boolean {
  const path = href.split('?')[0];
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`);
}
