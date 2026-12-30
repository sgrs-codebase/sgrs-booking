import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  createOpsOAuthClient,
  getOpsAuthConfig,
  isOpsPortalEnabled,
  OAUTH_STATE_COOKIE,
} from '@/lib/ops-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isOpsPortalEnabled()) {
    return new NextResponse('Not found', { status: 404 });
  }

  const config = getOpsAuthConfig();
  if (!config) return new NextResponse('Portal authentication is not configured', { status: 503 });

  const state = randomBytes(32).toString('hex');
  const authorizationUrl = createOpsOAuthClient(config).generateAuthUrl({
    access_type: 'online',
    include_granted_scopes: false,
    prompt: 'select_account',
    scope: ['openid', 'email'],
    state,
  });

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 10 * 60,
  });
  return response;
}
