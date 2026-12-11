import { CalendarDays, Home, MessageCircle, GraduationCap, ShoppingBag, UserRound, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Bảng tin', icon: Home },
  { href: '/chat', label: 'Tin nhắn', icon: MessageCircle },
  { href: '/classes', label: 'Lớp học', icon: GraduationCap },
  { href: '/calendar', label: 'Lịch', icon: CalendarDays },
  { href: '/market', label: 'Chợ', icon: ShoppingBag },
  { href: '/settings', label: 'Cá nhân', icon: UserRound },
];

export function isActive(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}
