import { NextResponse } from 'next/server';
import { buildClearSessionCookieOptions } from '@/infrastructure/auth/session';

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(buildClearSessionCookieOptions());
  return response;
}
