/**
 * Đọc giá người dùng gõ theo thói quen: "35000", "35.000", "35,000", "35 000 đ", "35k", "1,5tr", "2tr5".
 * Trả về số đồng, hoặc null nếu không hiểu được.
 */
export function parseVnd(input: string): number | null {
  let s = input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/(đồng|đ|vnđ|vnd|₫)$/u, '');
  // "2tr5" là 2.500.000, "1tr250" là 1.250.000. Hai chữ số ("2tr50") thì mỗi người hiểu một kiểu nên không nhận.
  const split = /^(\d+)(?:tr|triệu)(\d|\d{3})$/u.exec(s);
  if (split) return Number(split[1]) * 1_000_000 + Number(split[2].padEnd(3, '0')) * 1_000;
  let unit = 1;
  if (/(k|nghìn|ngàn)$/u.test(s)) {
    unit = 1_000;
    s = s.replace(/(k|nghìn|ngàn)$/u, '');
  } else if (/(tr|triệu)$/u.test(s)) {
    unit = 1_000_000;
    s = s.replace(/(tr|triệu)$/u, '');
  }
  if (!s) return null;
  if (unit > 1) {
    // "1,5k" / "1.5tr": dấu là phần thập phân.
    if (!/^\d+([.,]\d+)?$/.test(s)) return null;
    return Math.round(Number(s.replace(',', '.')) * unit);
  }
  // Không đơn vị: dấu chấm/phẩy/cách là phân cách hàng nghìn.
  if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(s)) return null;
  return Number(s.replace(/[.,]/g, ''));
}
