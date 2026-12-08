const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

/** Giá hiển thị theo đồng Việt Nam, ví dụ "50.000 ₫". */
export const formatVnd = (n: number) => vnd.format(n);
