/** Khóa localStorage lưu lựa chọn giao diện. Không có 'use client': layout (máy chủ) nhúng chuỗi script này. */
export const THEME_KEY = 'utt-theme';

/**
 * Chạy trong <head> trước khi vẽ trang để không bị nháy màu sáng khi đang chọn giao diện tối.
 * Giữ nội dung ngắn, không phụ thuộc gì: được nhúng nguyên văn vào app/layout.tsx.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem('${THEME_KEY}')||'system';var d=c==='dark'||(c==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light'}catch(e){}})()`;
