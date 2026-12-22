const TZ = 'Asia/Ho_Chi_Minh';
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const vnClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const toMinutes = (hhmm: string | null | undefined): number | null => {
  const m = hhmm ? HHMM.exec(hhmm) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * Đang trong giờ yên lặng của người dùng (tính theo giờ Việt Nam, không phải UTC)?
 * Khoảng là [quietFrom, quietTo): có thể qua nửa đêm (22:00–06:00). Thiếu một đầu hoặc hai đầu trùng nhau thì không yên lặng.
 */
export function isQuietNow(user: { quietFrom: string | null; quietTo: string | null }, now: Date): boolean {
  const from = toMinutes(user.quietFrom);
  const to = toMinutes(user.quietTo);
  if (from === null || to === null || from === to) return false;
  const parts = Object.fromEntries(vnClock.formatToParts(now).map((p) => [p.type, p.value]));
  const cur = Number(parts.hour) * 60 + Number(parts.minute);
  return from < to ? cur >= from && cur < to : cur >= from || cur < to;
}
