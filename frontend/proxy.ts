import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Chưa có cookie phiên `sid` thì đưa về /login (kèm ?next= để quay lại đúng trang). Việc kiểm tra quyền thật nằm ở API. */
export function proxy(request: NextRequest) {
  if (request.cookies.has('sid')) return NextResponse.next();
  const url = new URL('/login', request.url);
  const { pathname, search } = request.nextUrl;
  if (pathname !== '/' && !pathname.startsWith('/pending')) url.searchParams.set('next', pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!login|api|_next|icons|favicon.ico|manifest.webmanifest|sw.js).*)'],
};
