export { parseVnd } from '@utt/shared';

const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

/** Giá hiển thị theo đồng Việt Nam, ví dụ "50.000 ₫"; giá 0 là cho tặng. */
export const formatVnd = (n: number) => (n === 0 ? 'Cho tặng miễn phí' : vnd.format(n));
