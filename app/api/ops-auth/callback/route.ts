import { NextRequest, NextResponse } from 'next/server';
import {
  createOpsOAuthClient,
  createOpsSessionCookieValue,
  getOpsAuthConfig,
  getOpsSessionCookieName,
  getOpsSessionMaxAgeSeconds,
  isOpsEmailAllowed,
  isOpsPortalEnabled,
  OAUTH_STATE_COOKIE,
} from '@/lib/ops-auth';

export const dynamic = 'force-dynamic';

function redirectToPortal(request: NextRequest, result?: string) {
  const destination = new URL('/ops', request.url);
  if (result) destination.searchParams.set('auth', result);
  const response = NextResponse.redirect(destination);
  response.cookies.delete(OAUTH_STATE_COOKIE);
  return response;
}

export async function GET(request: NextRequest) {
  if (!isOpsPortalEnabled()) {
    return new NextResponse('Not found', { status: 404 });
  }

  const config = getOpsAuthConfig();
  if (!config) return new NextResponse('Portal authentication is not configured', { status: 503 });

  const state = request.nextUrl.searchParams.get('state');
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  const code = request.nextUrl.searchParams.get('code');
  const providerError = request.nextUrl.searchParams.get('error');

  if (!state || !expectedState || state !== expectedState) return redirectToPortal(request, 'state');
  if (providerError || !code) return redirectToPortal(request, 'cancelled');

  try {
    const oauth = createOpsOAuthClient(config);
    const { tokens } = await oauth.getToken(code);
    if (!tokens.id_token) return redirectToPortal(request, 'failed');

    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.clientId });
    const payload = ticket.getPayload();
    const email = payload?.email?.trim().toLowerCase();
    if (!email || payload?.email_verified !== true || !isOpsEmailAllowed(email, config)) {
      return redirectToPortal(request, 'denied');
    }

    const response = NextResponse.redirect(new URL('/ops', request.url));
    response.cookies.set(getOpsSessionCookieName(), createOpsSessionCookieValue(email, config), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: getOpsSessionMaxAgeSeconds(),
    });
    response.cookies.delete(OAUTH_STATE_COOKIE);
    return response;
  } catch {
    return redirectToPortal(request, 'failed');
  }
}
