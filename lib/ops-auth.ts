import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { OAuth2Client } from 'google-auth-library';

const SESSION_COOKIE = 'sgrs_ops_session';
export const OAUTH_STATE_COOKIE = 'sgrs_ops_oauth_state';
const SESSION_SECONDS = 8 * 60 * 60;

/** The internal funnel is intentionally unavailable on Vercel Production. */
export function isOpsPortalEnabled(): boolean {
  return process.env.OPS_PORTAL_ENABLED === 'true' && process.env.VERCEL_ENV !== 'production';
}

/** Practice writes are Preview-only and remain independently switchable. */
export function isOpsPracticeEnabled(): boolean {
  return isOpsPortalEnabled() && process.env.OPS_PRACTICE_ENABLED === 'true';
}

export function isOpsPracticeUserAllowed(email: string): boolean {
  const allowedEmails = new Set(
    (process.env.OPS_PRACTICE_ALLOWED_EMAILS || '')
      .split(',')
      .map(value => value.trim().toLowerCase())
      .filter(Boolean),
  );
  return allowedEmails.has(email.trim().toLowerCase());
}

/** Real-booking shadow entry is Preview-only and independently switchable. */
export function isOpsLivePilotEnabled(): boolean {
  return isOpsPortalEnabled() && process.env.OPS_LIVE_PILOT_ENABLED === 'true';
}

export function isOpsLivePilotUserAllowed(email: string): boolean {
  const allowedEmails = new Set(
    (process.env.OPS_LIVE_PILOT_ALLOWED_EMAILS || '')
      .split(',')
      .map(value => value.trim().toLowerCase())
      .filter(Boolean),
  );
  return allowedEmails.has(email.trim().toLowerCase());
}

/** Boat allocation and Ops handover belong to the Ops PIC. System admin may assist in Preview. */
export function canManagePilotBoatAllocation(email: string): boolean {
  const normalizedEmail = email.trim().toLowerCase();
  return normalizedEmail === 'ops.resav@saigonriverstar.com' || normalizedEmail === 'linh.bui@saigonriverstar.com';
}

export interface OpsAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  sessionSecret: string;
  allowedEmails: Set<string>;
}

export interface OpsSession {
  email: string;
  expiresAt: number;
}

function getEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

export function getOpsAuthConfig(): OpsAuthConfig | null {
  const clientId = getEnv('OPS_GOOGLE_CLIENT_ID');
  const clientSecret = getEnv('OPS_GOOGLE_CLIENT_SECRET');
  const redirectUri = getEnv('OPS_AUTH_REDIRECT_URI');
  const sessionSecret = getEnv('OPS_SESSION_SECRET');
  const allowedEmails = new Set(
    (getEnv('OPS_ALLOWED_EMAILS') || '')
      .split(',')
      .map(email => email.trim().toLowerCase())
      .filter(Boolean),
  );

  if (
    !clientId ||
    !clientSecret ||
    !redirectUri ||
    !sessionSecret ||
    sessionSecret.length < 32 ||
    allowedEmails.size === 0
  ) return null;

  return { clientId, clientSecret, redirectUri, sessionSecret, allowedEmails };
}

export function isOpsAuthConfigured(): boolean {
  return getOpsAuthConfig() !== null;
}

export function createOpsOAuthClient(config: OpsAuthConfig): OAuth2Client {
  return new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
}

export function createOpsSessionCookieValue(email: string, config: OpsAuthConfig, now = Date.now()): string {
  const payload: OpsSession = {
    email: email.trim().toLowerCase(),
    expiresAt: Math.floor(now / 1000) + SESSION_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', config.sessionSecret).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyOpsSessionCookieValue(value: string | undefined, config: OpsAuthConfig, now = Date.now()): OpsSession | null {
  if (!value) return null;
  const [encodedPayload, receivedSignature, extra] = value.split('.');
  if (!encodedPayload || !receivedSignature || extra) return null;

  const expectedSignature = createHmac('sha256', config.sessionSecret)
    .update(encodedPayload)
    .digest('base64url');
  const expected = Buffer.from(expectedSignature);
  const received = Buffer.from(receivedSignature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

  try {
    const session = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<OpsSession>;
    const email = typeof session.email === 'string' ? session.email.trim().toLowerCase() : '';
    const expiresAt = typeof session.expiresAt === 'number' ? session.expiresAt : 0;
    if (!email || !config.allowedEmails.has(email) || expiresAt <= Math.floor(now / 1000)) return null;
    return { email, expiresAt };
  } catch {
    return null;
  }
}

export async function getCurrentOpsSession(): Promise<OpsSession | null> {
  const config = getOpsAuthConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return verifyOpsSessionCookieValue(cookieStore.get(SESSION_COOKIE)?.value, config);
}

export function getOpsSessionCookieName(): string {
  return SESSION_COOKIE;
}

export function getOpsSessionMaxAgeSeconds(): number {
  return SESSION_SECONDS;
}

export function isOpsEmailAllowed(email: string, config: OpsAuthConfig): boolean {
  return config.allowedEmails.has(email.trim().toLowerCase());
}
