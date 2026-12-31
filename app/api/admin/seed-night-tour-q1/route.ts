import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ensureNightTourQ1Schedule2027 } from '@/lib/night-tour-admin';

export const dynamic = 'force-dynamic';

function tokenMatches(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== 'production') {
    return NextResponse.json({ error: 'Production only.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const expectedToken = process.env.NIGHT_TOUR_Q1_SEED_TOKEN?.trim();
  if (!expectedToken) return NextResponse.json({ error: 'Seed action is disabled.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });

  let providedToken = request.headers.get('x-sgrs-seed-token') || '';
  if (!providedToken) {
    try {
      const form = await request.formData();
      providedToken = String(form.get('token') || '');
    } catch {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  if (!tokenMatches(providedToken, expectedToken)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const result = await ensureNightTourQ1Schedule2027();
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[Night Tour seed] Failed (${errorName})`);
    return NextResponse.json({ error: 'Could not seed Night Tour dates.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
