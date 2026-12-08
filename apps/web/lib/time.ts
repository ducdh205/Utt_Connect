const TZ = 'Asia/Ho_Chi_Minh';
const hm = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const dm = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: TZ });
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

/** Giờ:phút theo giờ Việt Nam. */
export const formatTime = (iso: string | number | Date) => hm.format(new Date(iso));

/** Hôm nay → giờ:phút, ngày khác → dd/MM. */
export function formatShort(iso: string): string {
  const d = new Date(iso);
  return ymd.format(d) === ymd.format(new Date()) ? hm.format(d) : dm.format(d);
}

const dmy = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ });
/** Ngày dd/MM/yyyy theo giờ Việt Nam. */
export const formatDate = (iso: string | number | Date) => dmy.format(new Date(iso));

/** "vừa xong", "5 phút trước", "3 giờ trước", "2 ngày trước"; quá 7 ngày thì ngày dd/MM/yyyy theo giờ Việt Nam. */
export function formatRelative(iso: string | number | Date, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'vừa xong';
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  if (day <= 7) return `${day} ngày trước`;
  return dmy.format(new Date(iso));
}
