import { SESSION_COOKIE } from '@bag-erp/shared';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Sends a visitor with no session cookie straight to the sign-in page, before
 * any screen renders. This is only a shortcut: a cookie can be stale or made
 * up, so every screen still asks the API who the user is, and the API checks
 * every request on its own.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  // Everything except the API proxy, Next's own files, the default icon
  // (the sign-in page's tab shows it) and the sign-in page.
  matcher: ['/((?!api/|_next/|favicon.ico|default-icon.svg|login).*)'],
};
