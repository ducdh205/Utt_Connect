/** Xếp theo thứ tự xét: Edge, Cốc Cốc, Samsung Internet đều tự nhận thêm là Chrome, và Chrome tự nhận thêm là Safari. */
const BROWSERS: [RegExp, string][] = [
  [/coc_coc_browser\//, 'Cốc Cốc'],
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/(Firefox|FxiOS)\//, 'Firefox'],
  [/(Chrome|CriOS)\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
/** iPhone và iPad cũng ghi "Mac OS X", Android cũng ghi "Linux". */
const SYSTEMS: [RegExp, string][] = [
  [/Windows/, 'Windows'],
  [/Android/, 'Android'],
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

export const UNKNOWN_DEVICE = 'Máy chưa rõ tên';

/** Tên máy cho người đọc, lấy từ header User-Agent: "Chrome trên Windows". */
export function deviceName(userAgent = ''): string {
  const find = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(userAgent))?.[1];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? `${browser} trên ${system}` : UNKNOWN_DEVICE;
}
