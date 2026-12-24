'use client';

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
import { usePathname } from 'next/navigation';
import { useState } from 'react';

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

/** Menu trái (máy tính); người kiểm duyệt có thêm staffShortcuts() ở cuối. */
export const SIDE_NAV: NavItem[] = [
  { href: '/', label: 'Bảng tin', icon: Home },
  { href: '/chat', label: 'Tin nhắn', icon: MessageCircle },
  { href: '/classes', label: 'Lớp học', icon: GraduationCap },
  { href: '/groups', label: 'Hội nhóm', icon: Users },
  { href: '/community', label: 'Cộng đồng', icon: Handshake },
  { href: '/calendar', label: 'Lịch', icon: CalendarDays },
  { href: '/market', label: 'Chợ', icon: ShoppingBag },
  { href: '/notifications', label: 'Thông báo', icon: Bell },
  { href: '/settings', label: 'Cài đặt', icon: Settings },
];

/** Lối tắt ở trang Menu (điện thoại): như menu trái, thêm Tìm kiếm vì ở đó không có ô tìm. */
export const SHORTCUTS: NavItem[] = [
  ...SIDE_NAV.slice(1, -1),
  { href: '/search', label: 'Tìm kiếm', icon: Search },
  ...SIDE_NAV.slice(-1),
];

export function staffShortcuts(role: string | undefined): NavItem[] {
  const out: NavItem[] = [];
  if (isStaff(role)) out.push({ href: '/moderation', label: 'Kiểm duyệt', icon: ShieldCheck });
  if (role === 'ADMIN') out.push({ href: '/admin', label: 'Quản trị', icon: Wrench });
  return out;
}

export function isActive(pathname: string, href: string): boolean {
  const path = href.split('?')[0];
  // Trang môn học mở ra từ lớp nên thuộc mục Lớp học.
  const at = pathname.replace(/^\/courses\//, '/classes/');
  return path === '/' ? at === '/' : at === path || at.startsWith(`${path}/`);
}

const ORDER = [...SIDE_NAV, ...staffShortcuts('ADMIN')];

/** Chỗ của trang trên menu, để biết nội dung mới trượt vào từ phía nào. Trang con nằm ngay sau mục của nó. */
export function navIndex(pathname: string): number {
  const i = ORDER.findIndex(({ href }) => isActive(pathname, href));
  return i < 0 ? ORDER.length : i + (pathname === ORDER[i].href ? 0 : 0.5);
}

/** Đường dẫn để tô sáng mục trên menu: bấm là sáng ngay (gọi hàm trả về ở onNavigate), không chờ trang tới. */
export function useNavTarget(): [string, (href: string) => void] {
  const pathname = usePathname();
  const [state, setState] = useState({ pathname, target: pathname });
  if (state.pathname !== pathname) setState({ pathname, target: pathname });
  return [state.target, (target) => setState({ pathname, target })];
}
