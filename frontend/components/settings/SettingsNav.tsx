'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { loadFailed, LoadState } from '@/components/ui/LoadState';
import { useBlocks } from '@/lib/blocks';
import { FONT_SIZE_LABELS, useFontSize } from '@/lib/font-size';
import { pushQuery, type PushState } from '@/lib/push';
import { POLICY_LABELS, useDevices, useMySetting, useSettings, type MySettings } from '@/lib/settings';
import { THEME_LABELS, useTheme } from '@/lib/theme';
import { MESSAGE_POLICY } from './PolicySelect';
import { SECTIONS, type SectionSlug } from './sections';

const PUSH_LABELS: Record<PushState, string> = {
  on: 'đang bật',
  off: 'đang tắt',
  denied: 'trình duyệt đang chặn',
  unsupported: 'chưa hỗ trợ',
  'ios-browser': 'cần thêm vào màn hình chính',
};

/** Danh sách mục, mỗi dòng ghi lựa chọn hiện tại. Chưa tải được lựa chọn thì các mục vẫn bấm được. */
export function SettingsNav({ open }: { open?: SectionSlug }) {
  const pathname = usePathname();
  const q = useSettings();
  const blocks = useBlocks().data?.items.length;
  const devices = useDevices().data?.items.length;
  const [theme] = useTheme();
  const [fontSize] = useFontSize();
  const push = useQuery(pushQuery);
  const pushNow = push.data ? PUSH_LABELS[push.data] : loadFailed(push) && 'chưa kiểm tra được';
  const me = q.data;
  const current: Record<SectionSlug, React.ReactNode> = {
    account: me?.name,
    privacy: me && <MessagePolicyNow me={me} />,
    notifications: pushNow && `Máy này: ${pushNow}`,
    appearance: `${THEME_LABELS[theme]}, cỡ chữ ${FONT_SIZE_LABELS[fontSize]}`,
    devices: devices && `${devices} máy đang đăng nhập`,
    blocked: blocks === undefined ? null : blocks ? `${blocks} người` : 'Chưa chặn ai',
  };
  return (
    <>
      <Card>
        <nav aria-label="Các mục cài đặt">
          <ul className="flex flex-col p-1">
            {SECTIONS.map(({ slug, label, icon: Icon }) => (
              <li key={slug}>
                <Link
                  href={`/settings/${slug}`}
                  aria-current={pathname === `/settings/${slug}` ? 'page' : undefined}
                  // Điện thoại: /settings chưa mở mục nào nên không tô.
                  className={`flex min-h-16 items-center gap-3 rounded-xl px-3 py-2 hover:bg-hover ${slug === open ? 'lg:bg-brand-soft lg:text-brand' : ''}`}
                >
                  <Icon size={22} aria-hidden className="shrink-0 text-brand" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{label}</span>
                    <span className="block text-sm break-words text-muted">{current[slug]}</span>
                  </span>
                  <ChevronRight size={20} aria-hidden className="shrink-0 text-muted lg:hidden" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Card>
      {/* Máy tính: mục đang mở bên cạnh đã báo. */}
      <div className="empty:hidden lg:hidden">
        <LoadState compact q={q} label="" message="Không tải được cài đặt." />
      </div>
    </>
  );
}

function MessagePolicyNow({ me }: { me: MySettings }) {
  const { value } = useMySetting<'messagePolicy'>(...MESSAGE_POLICY, me);
  return `Ai được nhắn tin: ${POLICY_LABELS[value.messagePolicy]}`;
}
