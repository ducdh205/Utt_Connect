const TZ = 'Asia/Ho_Chi_Minh';
const hm = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });

/** Giờ:phút theo giờ Việt Nam. */
export const formatTime = (iso: string | number | Date) => hm.format(new Date(iso));

/** Hôm nay → giờ:phút, ngày khác → dd/MM. */
export function formatShort(iso: string): string {
  const d = new Date(iso);
  return ymd.format(d) === ymd.format(new Date()) ? hm.format(d) : shortDayKey(ymd.format(d));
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

/** Ngày yyyy-MM-dd theo giờ Việt Nam. */
export const vnDayKey = (iso: string | number | Date) => ymd.format(new Date(iso));

/** Ngày thứ Hai (yyyy-MM-dd) của tuần chứa thời điểm này, theo giờ Việt Nam. */
export function vnWeekStart(iso: string | number | Date): string {
  const [y, m, d] = vnDayKey(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

/** dd/MM từ chuỗi yyyy-MM-dd, cộng thêm `plusDays` ngày. */
export function shortDayKey(key: string, plusDays = 0): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + plusDays));
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: TZ });
/** "Thứ Ba, 08/12" theo giờ Việt Nam. */
export const formatDayHeading = (iso: string | number | Date) => {
  const w = weekday.format(new Date(iso));
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}, ${shortDayKey(vnDayKey(iso))}`;
};

const dtFull = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TZ,
});
/** "18:30 20/12/2026" theo giờ Việt Nam. */
export const formatDateTime = (iso: string | number | Date) => {
  const parts = Object.fromEntries(dtFull.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
};

/** "18:30 20/12" theo giờ Việt Nam. */
export const formatTimeDay = (iso: string) => `${formatTime(iso)} ${shortDayKey(vnDayKey(iso))}`;
