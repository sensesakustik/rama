import { getSessionCookie } from 'better-auth/cookies'
import { NextResponse, type NextRequest } from 'next/server'

// Quick check before a page loads: no login cookie means straight to the login page.
// The real check (valid session, access not suspended) runs on the server for every page and action.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request, { cookiePrefix: 'rama' })) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return NextResponse.next()
}

export const config = {
  // Everything except the login page, the login API, Next's own files and static assets.
  matcher: ['/((?!login|api/auth|api/dev-login|_next/static|_next/image|favicon.ico|images/|robots.txt).*)'],
}
