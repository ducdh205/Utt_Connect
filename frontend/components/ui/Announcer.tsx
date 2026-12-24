import { ANNOUNCER_ID } from '@/lib/announce';

/** Vùng đọc cho trình đọc màn hình, chữ do announce() đặt vào. */
export function Announcer() {
  return <div id={ANNOUNCER_ID} aria-live="polite" className="sr-only" />;
}
