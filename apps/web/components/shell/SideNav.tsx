'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV_ITEMS, isActive } from './nav-items';

export function SideNav() {
  const pathname = usePathname();
  return (
    <aside
      data-testid="side-nav"
      className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 bg-brand p-4 text-surface lg:flex"
    >
      <span className="px-3 pt-2 text-xl font-bold">UTT Connect</span>
      <nav aria-label="Điều hướng chính">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium ${
                    active ? 'text-accent' : 'text-surface'
                  }`}
                >
                  <Icon size={22} aria-hidden />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
