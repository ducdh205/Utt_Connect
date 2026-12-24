import Link from 'next/link';
import { Avatar } from './Avatar';

/** Một người trong danh sách, bấm vào thì mở trang cá nhân; `children` là các nút bên phải, hết chỗ thì xuống dòng. */
export function PersonRow({
  user,
  detail,
  testId = 'person',
  children,
}: {
  user: { id: string; name: string; avatarUrl?: string | null };
  detail?: React.ReactNode;
  testId?: string;
  children?: React.ReactNode;
}) {
  return (
    <li data-testid={testId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <Link href={`/u/${user.id}`} className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-3">
        <Avatar name={user.name} id={user.id} src={user.avatarUrl} size="md" />
        <span className="min-w-0">
          <span className="block font-semibold break-words text-ink">{user.name}</span>
          {detail && <span className="block text-sm break-words text-muted">{detail}</span>}
        </span>
      </Link>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </li>
  );
}
