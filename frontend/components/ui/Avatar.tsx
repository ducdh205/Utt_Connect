/* eslint-disable @next/next/no-img-element */

// Danh sách tĩnh để Tailwind thấy đủ lớp màu; chữ trắng trên các nền này đều đạt ≥ 4,5:1.
const BG = ['bg-av1', 'bg-av2', 'bg-av3', 'bg-av4', 'bg-av5', 'bg-av6'];

const SIZES = {
  xs: 'h-7 w-7 text-[0.6875rem]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
  // Đè lên ảnh bìa nên tính bằng px: chữ phóng to thì ảnh không trồi khỏi bìa.
  hero: 'size-[128px] text-[36px] lg:size-[160px] lg:text-[48px]',
} as const;

type AvatarSize = keyof typeof SIZES;

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Hai chữ cái: chữ đầu của tên (từ cuối) và họ (từ đầu), kiểu tên Việt "Nguyễn Văn An" → "AN". */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const last = parts[parts.length - 1][0];
  return (parts.length > 1 ? last + parts[0][0] : last).toUpperCase();
}

export function Avatar({
  name,
  id,
  src,
  size = 'md',
  online,
  ring,
  className = '',
}: {
  name: string;
  /** Dùng để chọn màu nền ổn định; mặc định theo tên. */
  id?: string;
  src?: string | null;
  size?: AvatarSize;
  online?: boolean;
  /** Viền trắng dày (ảnh đại diện đè lên ảnh bìa). */
  ring?: boolean;
  className?: string;
}) {
  const box = `${SIZES[size]} ${ring ? 'ring-4 ring-surface' : ''} relative inline-flex shrink-0 items-center justify-center rounded-full`;
  return (
    <span className={`${box} ${className}`} aria-hidden>
      {src ? (
        <img src={src} alt="" className="h-full w-full rounded-full bg-canvas object-cover" />
      ) : (
        <span
          className={`flex h-full w-full items-center justify-center rounded-full font-bold text-white ${BG[hash(id ?? name) % BG.length]}`}
        >
          {initials(name)}
        </span>
      )}
      {online && <span className="absolute right-0 bottom-0 h-3 w-3 rounded-full bg-online ring-2 ring-surface" />}
    </span>
  );
}
