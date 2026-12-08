import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Chưa có cookie phiên `sid` thì đưa về /login. Việc kiểm tra quyền thật nằm ở API. */
export function proxy(request: NextRequest) {
  if (request.cookies.has('sid')) return NextResponse.next();
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  matcher: ['/((?!login|api|_next|icons|favicon.ico|manifest.webmanifest|sw.js).*)'],
};
