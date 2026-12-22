export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
/** Việt Nam luôn là UTC+7, không có giờ mùa hè. */
export const VN_OFFSET_MS = 7 * HOUR_MS;

const VN = { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' } as const;
const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
const dateFormat = new Intl.DateTimeFormat('vi-VN', VN);
const timeDateFormat = new Intl.DateTimeFormat('vi-VN', { ...VN, ...TIME });
const partsFormat = new Intl.DateTimeFormat('en-GB', { ...VN, ...TIME });

/** Ngày theo giờ Việt Nam: `dd/MM/yyyy`. */
export const formatVnDate = (d: Date): string => dateFormat.format(d);

/** Giờ rồi tới ngày theo giờ Việt Nam: `HH:mm dd/MM/yyyy`. */
export const formatVnTimeDate = (d: Date): string => timeDateFormat.format(d);

/** Ngày rồi tới giờ theo giờ Việt Nam: `dd/MM/yyyy HH:mm`. */
export function formatVnDateTime(d: Date): string {
  const p = Object.fromEntries(partsFormat.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
