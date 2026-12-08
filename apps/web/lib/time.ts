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
