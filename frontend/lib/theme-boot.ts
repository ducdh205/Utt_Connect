/** Khóa localStorage lưu lựa chọn giao diện và cỡ chữ. Không có 'use client': layout (máy chủ) nhúng chuỗi script này. */
export const THEME_KEY = 'utt-theme';
export const FONT_SIZE_KEY = 'utt-font-size';

/**
 * Chạy trong <head> trước khi vẽ trang để không bị nháy màu sáng khi đang chọn giao diện tối, không nháy cỡ chữ; chọn
 * "Theo thiết bị" thì máy đổi sáng tối là trang nào cũng đổi theo ngay. Tạo luôn thẻ theme-color (màu thanh trình duyệt
 * trên điện thoại) theo giao diện thật, vì Next chỉ khai báo được theo máy.
 * Giữ nội dung ngắn, không phụ thuộc gì: được nhúng nguyên văn vào app/layout.tsx.
 */
export const BOOT_SCRIPT = `(function(){var e=document.documentElement,m=document.createElement('meta'),q=matchMedia('(prefers-color-scheme: dark)');m.name='theme-color';function a(){try{var c=localStorage.getItem('${THEME_KEY}')||'system';e.dataset.theme=c==='dark'||(c==='system'&&q.matches)?'dark':'light';e.dataset.fontSize=localStorage.getItem('${FONT_SIZE_KEY}')||'normal'}catch(x){}m.content=getComputedStyle(e).getPropertyValue('--surface')}a();document.head.appendChild(m);q.addEventListener('change',a)})()`;
