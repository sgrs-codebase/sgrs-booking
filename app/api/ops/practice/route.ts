import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getCurrentOpsSession,
  isOpsPracticeEnabled,
  isOpsPracticeUserAllowed,
} from '@/lib/ops-auth';
import {
  createPracticeBooking,
  createPracticeDeparture,
  getPracticeSnapshot,
  PracticeStoreError,
} from '@/lib/ops-practice-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const departureSchema = z.object({
  kind: z.literal('departure'),
  productCode: z.enum(['CCHL', 'CCHO']),
  date: z.string().max(10),
  retailBoatCode: z.string().trim().min(1).max(40),
  capacity: z.number().int().min(1).max(30),
  seriesConfirmed: z.boolean(),
  seriesBookingCode: z.string().trim().max(60).default(''),
  seriesBoatCode: z.string().trim().max(40).default(''),
}).strict();

const bookingSchema = z.object({
  kind: z.literal('booking'),
  departureId: z.string().max(100).default(''),
  sourceType: z.enum(['TA_DMC', 'WEBSITE', 'SALES_MANUAL']),
  customerCategory: z.enum(['B2B', 'B2C', 'B2B2C', 'UNCLASSIFIED']),
  bookingMode: z.enum(['SIC', 'PRIVATE', 'CHARTER']),
  productCode: z.enum(['CCHL', 'CCHO']),
  date: z.string().max(10),
  passengerCount: z.number().int().min(1).max(30),
  status: z.enum(['NEW_REQUEST', 'PENDING', 'CONFIRMED', 'CANCELLED', 'DONE']),
}).strict();

const createSchema = z.discriminatedUnion('kind', [departureSchema, bookingSchema]);

async function authorize(request: NextRequest) {
  if (!isOpsPracticeEnabled()) return { response: NextResponse.json({ error: 'Practice area is unavailable' }, { status: 404 }) };
  const session = await getCurrentOpsSession();
  if (!session) return { response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
  if (!isOpsPracticeUserAllowed(session.email)) return { response: NextResponse.json({ error: 'Account is not enabled for practice' }, { status: 403 }) };
  if (request.method === 'POST') {
    const origin = request.headers.get('origin');
    if (!origin || new URL(origin).host !== request.nextUrl.host) {
      return { response: NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 }) };
    }
  }
  return { session };
}

function noStoreJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    return noStoreJson({ ok: true, snapshot: await getPracticeSnapshot() });
  } catch (error) {
    const status = error instanceof PracticeStoreError ? error.status : 503;
    const message = error instanceof PracticeStoreError ? error.message : 'Practice storage could not be read';
    return noStoreJson({ ok: false, error: message }, status);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    const json: unknown = await request.json();
    const parsed = createSchema.safeParse(json);
    if (!parsed.success) return noStoreJson({ ok: false, error: 'Dữ liệu luyện tập chưa hợp lệ', code: 'INVALID_INPUT' }, 400);
    if (parsed.data.kind === 'departure') {
      const departure = await createPracticeDeparture(parsed.data);
      return noStoreJson({ ok: true, departure }, 201);
    }
    const booking = await createPracticeBooking(parsed.data);
    return noStoreJson({ ok: true, booking }, 201);
  } catch (error) {
    const status = error instanceof PracticeStoreError ? error.status : 503;
    const message = error instanceof PracticeStoreError ? error.message : 'Practice storage could not save this record';
    const code = error instanceof PracticeStoreError ? error.code : 'PRACTICE_WRITE_FAILED';
    return noStoreJson({ ok: false, error: message, code }, status);
  }
}
