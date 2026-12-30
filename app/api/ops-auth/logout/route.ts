import { NextRequest, NextResponse } from 'next/server';
import { getOpsSessionCookieName, isOpsPortalEnabled } from '@/lib/ops-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isOpsPortalEnabled()) {
    return new NextResponse('Not found', { status: 404 });
  }

  const response = NextResponse.redirect(new URL('/ops', request.url), 303);
  response.cookies.set(getOpsSessionCookieName(), '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
