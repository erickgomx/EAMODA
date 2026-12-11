import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/infrastructure/auth/session';

export function proxy(request: NextRequest) {
  const demoAllowed = process.env.ALLOW_DEMO_SWITCHER !== 'false';
  if (demoAllowed) {
    return NextResponse.next();
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionToken) {
    const loginUrl = new URL('/entrar', request.url);
    loginUrl.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/lojista/:path*', '/mototaxi/:path*'],
};
