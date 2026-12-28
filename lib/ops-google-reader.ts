import 'server-only';
import { getVercelOidcToken } from '@vercel/oidc';
import {
  isApprovedOpsSourceRange,
  OPS_APPROVED_SOURCE_RANGES,
} from '@/lib/ops-source-range-policy';

export { OPS_APPROVED_SOURCE_RANGES } from '@/lib/ops-source-range-policy';

export interface OpsSheetValueRange {
  range?: string;
  values?: unknown[][];
}

export interface OpsSheetProjection {
  spreadsheetId: string;
  values: OpsSheetValueRange[];
  syncedAt: string;
}

const READ_ONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const STS_ENDPOINT = 'https://sts.googleapis.com/v1/token';
const IAM_CREDENTIALS_ENDPOINT = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

async function getSheetsAccessToken(): Promise<string> {
  // Vercel's helper supplies a short-lived request-context OIDC token. Google
  // exchanges it through Workload Identity Federation, then the narrowly
  // scoped service account token is used for the read-only Sheets request.
  const subjectToken = await getVercelOidcToken();
  const audience = requiredEnv('OPS_GCP_WIF_AUDIENCE');
  const serviceAccountEmail = requiredEnv('OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL');

  const exchangeBody = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
    audience,
    requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    subject_token: subjectToken,
    scope: CLOUD_PLATFORM_SCOPE,
  });
  const exchangeResponse = await fetch(STS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: exchangeBody,
    cache: 'no-store',
  });
  if (!exchangeResponse.ok) {
    throw new Error(`Google identity exchange failed with HTTP ${exchangeResponse.status}`);
  }
  const exchangePayload = await exchangeResponse.json() as { access_token?: string };
  if (!exchangePayload.access_token) {
    throw new Error('Google identity exchange did not return an access token');
  }

  const impersonationUrl = `${IAM_CREDENTIALS_ENDPOINT}/${encodeURIComponent(serviceAccountEmail)}:generateAccessToken`;
  const impersonationResponse = await fetch(impersonationUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${exchangePayload.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      scope: [READ_ONLY_SCOPE],
      lifetime: '3600s',
    }),
    cache: 'no-store',
  });
  if (!impersonationResponse.ok) {
    throw new Error(`Google service-account impersonation failed with HTTP ${impersonationResponse.status}`);
  }
  const impersonationPayload = await impersonationResponse.json() as { accessToken?: string };
  if (!impersonationPayload.accessToken) {
    throw new Error('Google service-account impersonation did not return an access token');
  }
  return impersonationPayload.accessToken;
}

/**
 * Reads only the A1 ranges supplied by a server-side allowlisted adapter.
 * Callers must not pass full passenger-table ranges. No cell values are logged.
 */
export async function readOpsSheetProjection(
  spreadsheetId: string,
  ranges: readonly string[],
): Promise<OpsSheetProjection> {
  if (!spreadsheetId.trim()) throw new Error('Spreadsheet ID is required');
  if (ranges.length === 0) throw new Error('At least one allowed range is required');
  const salesSpreadsheetId = process.env.OPS_SALES_SHEET_ID?.trim() || '';
  const operationsSpreadsheetId = process.env.OPS_OPERATIONS_SHEET_ID?.trim() || '';
  if (ranges.some(range => !isApprovedOpsSourceRange(
    spreadsheetId,
    range,
    salesSpreadsheetId,
    operationsSpreadsheetId,
  ))) {
    throw new Error('Google Sheets range is not on the approved source list');
  }

  const accessToken = await getSheetsAccessToken();

  const query = new URLSearchParams({ majorDimension: 'ROWS' });
  for (const range of ranges) query.append('ranges', range);

  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    // Do not surface provider response bodies, which can contain account or
    // workbook details. Report a stable error to the caller instead.
    throw new Error(`Google Sheets read failed with HTTP ${response.status}`);
  }

  const payload = await response.json() as { valueRanges?: OpsSheetValueRange[] };
  return {
    spreadsheetId,
    values: payload.valueRanges ?? [],
    syncedAt: new Date().toISOString(),
  };
}
