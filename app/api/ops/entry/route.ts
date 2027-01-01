import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  getCurrentOpsSession,
  isOpsLivePilotEnabled,
  isOpsLivePilotUserAllowed,
  canManagePilotBoatAllocation,
} from '@/lib/ops-auth';
import {
  createPilotBooking,
  createPilotDeparture,
  getLivePilotSnapshot,
  LivePilotStoreError,
  updatePilotBooking,
  updatePilotDeparture,
} from '@/lib/ops-live-pilot-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bookingFields = {
  sourceSystem: z.enum(['SALES', 'WEBSITE', 'PORTAL', 'MANUAL']),
  sourceBookingRef: z.string().trim().max(100),
  sourceChannel: z.enum(['SALES', 'WEB', 'QR', 'OTA', 'CONCIERGE', 'OTHER']),
  sourceCategory: z.enum(['TA/DMC', 'OTA', 'Corporate', 'Overseas Agent', 'Concierge/Affiliates', 'Khách lẻ', 'Unclassified']),
  customerCode: z.string().regex(/^[A-Z0-9]{3}$/),
  serviceTier: z.enum(['', 'EXE', 'LUX']),
  codeMode: z.enum(['SIC', 'PRI', 'CHA']),
  operatingModeRaw: z.string().trim().max(80),
  productCode: z.enum(['CCBD', 'CCHL', 'CCHO', 'VSTA', 'SGRN']),
  bookingSegment: z.enum(['SERIES', 'NON_SERIES', 'UNCLASSIFIED']),
  status: z.enum(['NEW_REQUEST', 'PENDING', 'CONFIRMED', 'CANCELLED', 'DONE']),
  passengerCount: z.number().int().min(0).max(999),
  requestDate: z.string().max(10),
  serviceDate: z.string().max(10),
  departureTime: z.string().max(5),
  handoverStatus: z.enum(['PENDING', 'HANDED_OVER']),
  handoverDate: z.string().max(10),
  tourCode: z.string().trim().max(80),
  boatCode: z.string().trim().max(80),
  boatNote: z.string().trim().max(120),
  excelSyncStatus: z.enum(['NOT_COPIED', 'COPIED', 'MATCHED', 'MISMATCH']),
};

const createBookingSchema = z.object({ kind: z.literal('create-booking'), requestId: z.string().uuid(), ...bookingFields }).strict();
const updateBookingSchema = z.object({ kind: z.literal('update-booking'), id: z.string().min(1).max(100), expectedVersion: z.number().int().positive(), ...bookingFields }).strict();
const departureFields = {
  productCode: z.enum(['CCBD', 'CCHL', 'CCHO', 'VSTA', 'SGRN']),
  serviceDate: z.string().max(10),
  departureTime: z.string().max(5),
  allocationMode: z.enum(['RETAIL', 'SERIES_PRIVATE', 'CHARTER', 'OTHER']),
  boatCode: z.string().trim().max(80),
  boatNote: z.string().trim().max(120),
  capacityLimit: z.number().int().min(1).max(30),
  hasConfirmedSeries: z.boolean(),
  seriesBookingCode: z.string().trim().max(100),
  seriesBoatCode: z.string().trim().max(80),
  seriesBoatNote: z.string().trim().max(120),
  allocationStatus: z.enum(['DRAFT', 'CONFIRMED', 'REVIEW_REQUIRED', 'CLOSED']),
  sourceTourCode: z.string().trim().max(80),
  excelSyncStatus: z.enum(['NOT_COPIED', 'COPIED', 'MATCHED', 'MISMATCH']),
};
const createDepartureSchema = z.object({ kind: z.literal('create-departure'), ...departureFields }).strict();
const updateDepartureSchema = z.object({ kind: z.literal('update-departure'), id: z.string().min(1).max(100), expectedUpdatedAt: z.string().trim().min(1).max(40), ...departureFields }).strict();
const entrySchema = z.discriminatedUnion('kind', [createBookingSchema, updateBookingSchema, createDepartureSchema, updateDepartureSchema]);

function withoutKind<T extends { kind: string }>(value: T): Omit<T, 'kind'> {
  const copy = { ...value };
  delete (copy as Partial<T>).kind;
  return copy;
}

function actorAlias(email: string): string {
  const aliases: Record<string, string> = {
    'hos@saigonriverstar.com': 'HOS',
    'linh.bui@saigonriverstar.com': 'SYSTEM_ADMIN',
    'ops.resav@saigonriverstar.com': 'OPS_PIC',
    'sales@saigonriverstar.com': 'SALES_PIC',
  };
  return aliases[email.trim().toLowerCase()] || 'SGRS_STAFF';
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store, max-age=0' } });
}

async function authorize(request: NextRequest) {
  if (!isOpsLivePilotEnabled()) return { response: json({ ok: false, error: 'Pilot entry is unavailable' }, 404) };
  const session = await getCurrentOpsSession();
  if (!session) return { response: json({ ok: false, error: 'Đăng nhập Google Workspace trước khi tiếp tục.' }, 401) };
  if (!isOpsLivePilotUserAllowed(session.email)) return { response: json({ ok: false, error: 'Tài khoản chưa được cấp quyền nhập pilot.' }, 403) };
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (!origin || new URL(origin).host !== request.nextUrl.host) return { response: json({ ok: false, error: 'Cross-origin request rejected' }, 403) };
    const length = Number(request.headers.get('content-length') || 0);
    if (length > 16_384) return { response: json({ ok: false, error: 'Request quá lớn.' }, 413) };
  }
  return { session };
}

export async function GET(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    return json({ ok: true, snapshot: await getLivePilotSnapshot() });
  } catch (error) {
    const status = error instanceof LivePilotStoreError ? error.status : 503;
    const message = error instanceof LivePilotStoreError ? error.message : 'Không đọc được pilot ledger.';
    return json({ ok: false, error: message }, status);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorize(request);
  if ('response' in auth) return auth.response;
  try {
    const parsed = entrySchema.safeParse(await request.json() as unknown);
    if (!parsed.success) return json({ ok: false, error: 'Dữ liệu chưa hợp lệ. Kiểm tra các trường rồi thử lại.', code: 'INVALID_INPUT' }, 400);
    const data = parsed.data;
    const canManageBoatAllocation = canManagePilotBoatAllocation(auth.session.email);
    if (data.kind === 'create-booking') {
      return json({ ok: true, booking: await createPilotBooking(withoutKind(data), actorAlias(auth.session.email), canManageBoatAllocation) }, 201);
    }
    if (data.kind === 'update-booking') {
      return json({ ok: true, booking: await updatePilotBooking(withoutKind(data), actorAlias(auth.session.email), canManageBoatAllocation) });
    }
    if (data.kind === 'create-departure') {
      if (!canManageBoatAllocation) return json({ ok: false, error: 'Chỉ Ops PIC mới được tạo hoặc phân bổ tàu.', code: 'OPS_FIELDS_RESTRICTED' }, 403);
      return json({ ok: true, departure: await createPilotDeparture(withoutKind(data), actorAlias(auth.session.email)) }, 201);
    }
    if (!canManageBoatAllocation) return json({ ok: false, error: 'Chỉ Ops PIC mới được cập nhật allocation và phân tàu.', code: 'OPS_FIELDS_RESTRICTED' }, 403);
    return json({ ok: true, departure: await updatePilotDeparture(withoutKind(data), actorAlias(auth.session.email)) });
  } catch (error) {
    const status = error instanceof LivePilotStoreError ? error.status : 503;
    const message = error instanceof LivePilotStoreError ? error.message : 'Không lưu được dữ liệu pilot.';
    const code = error instanceof LivePilotStoreError ? error.code : 'PILOT_WRITE_FAILED';
    return json({ ok: false, error: message, code }, status);
  }
}
