import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Chưa có cookie phiên `sid`: mở / thì thấy trang giới thiệu (địa chỉ giữ nguyên), mở trang khác hoặc link tới một bài
 * (/?post=) thì về /login kèm ?next= để quay lại đúng chỗ. Việc kiểm tra quyền thật nằm ở API.
 */
export function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  if (pathname === '/gioi-thieu') return NextResponse.redirect(new URL('/', request.url));
  if (request.cookies.has('sid')) return NextResponse.next();
  if (pathname === '/' && !searchParams.has('post')) return NextResponse.rewrite(new URL('/gioi-thieu', request.url));
  const url = new URL('/login', request.url);
  if (!pathname.startsWith('/pending')) url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!login|api|_next|icons|favicon.ico|manifest.webmanifest|sw.js).*)'],
};
