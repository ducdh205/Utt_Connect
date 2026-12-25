'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { loadFailed } from '@/components/ui/LoadState';
import { useMe } from '@/lib/chat';
import { pushQuery } from '@/lib/push';

const KEY = 'utt-welcome';

interface Seen {
  dismissed?: boolean;
  classes?: boolean;
}

function readSeen(userId: string): Seen {
  try {
    return (JSON.parse(localStorage.getItem(`${KEY}:${userId}`) ?? '{}') as Seen) ?? {};
  } catch {
    return {};
  }
}

function writeSeen(userId: string, seen: Seen) {
  try {
    localStorage.setItem(`${KEY}:${userId}`, JSON.stringify(seen));
  } catch {
    // trình duyệt chặn lưu trữ: thẻ hiện lại lần sau, không sao
  }
}

/**
 * Thẻ "bắt đầu" cho người mới trên bảng tin: vài việc nên làm ngay (ảnh, giới thiệu, lớp học, thông báo).
 * Tự ẩn khi đã làm xong hết hoặc khi người dùng bấm đóng; nhớ theo từng tài khoản trên máy này.
 */
export function WelcomeCard() {
  const { data: me } = useMe();
  const [seen, setSeen] = useState<Seen | null>(null);
  const push = useQuery(pushQuery);

  useEffect(() => {
    if (me) setSeen(readSeen(me.id));
  }, [me]);

  if (!me || !seen || seen.dismissed || me.status !== 'ACTIVE') return null;
  // Chờ biết máy này đã bật chưa, để người đã xong hết không thấy thẻ nháy lên.
  if (!push.data && !loadFailed(push)) return null;

  const update = (patch: Seen) => {
    const next = { ...seen, ...patch };
    setSeen(next);
    writeSeen(me.id, next);
  };

  const steps = [
    { done: !!me.avatarUrl, label: 'Thêm ảnh đại diện', hint: 'để bạn bè và thầy cô nhận ra bạn', href: `/u/${me.id}` },
    {
      done: !!me.bio?.trim(),
      label: 'Viết vài dòng giới thiệu',
      hint: 'lớp, sở thích, điều bạn cần tìm',
      href: `/u/${me.id}`,
    },
    {
      done: !!seen.classes,
      label: 'Xem các lớp học của bạn',
      hint: 'thông báo, tài liệu và hạn nộp bài',
      href: '/classes',
      onClick: () => update({ classes: true }),
    },
    {
      done: push.data === 'on',
      label: 'Bật thông báo',
      hint: 'không bỏ lỡ tin nhắn và hạn nộp',
      href: '/settings/notifications',
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  return (
    <Card
      as="section"
      aria-labelledby="welcome-h"
      data-testid="welcome-card"
      className="relative flex flex-col gap-3 p-4"
    >
      <button
        type="button"
        onClick={() => update({ dismissed: true })}
        aria-label="Ẩn hướng dẫn bắt đầu"
        className="absolute top-2 right-2 flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-hover"
      >
        <X size={18} aria-hidden="true" />
      </button>
      <div className="pr-10">
        <h2 id="welcome-h" className="text-lg font-bold text-ink">
          Chào {me.name.split(' ').pop()}, bắt đầu nào!
        </h2>
        <p className="text-sm text-muted">
          Đã xong {doneCount}/{steps.length} bước
        </p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-hover" aria-hidden="true">
        <div
          className="h-full origin-left bg-brand transition-transform"
          style={{ transform: `scaleX(${doneCount / steps.length})` }}
        />
      </div>
      <ul className="flex flex-col">
        {steps.map((s) => (
          <li key={s.label}>
            <Link
              href={s.href}
              onClick={s.onClick}
              className="flex min-h-12 items-center gap-3 rounded-lg px-2 hover:bg-hover"
              aria-label={`${s.label}${s.done ? ' (đã xong)' : ''}`}
            >
              {s.done ? (
                <CheckCircle2 size={22} className="shrink-0 text-online" aria-hidden="true" />
              ) : (
                <Circle size={22} className="shrink-0 text-muted" aria-hidden="true" />
              )}
              <span className="flex flex-col">
                <span className={`font-semibold ${s.done ? 'text-muted line-through' : 'text-ink'}`}>{s.label}</span>
                <span className="text-sm text-muted">{s.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
