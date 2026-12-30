import 'server-only';
import { randomUUID } from 'node:crypto';
import { getVercelOidcToken } from '@vercel/oidc';

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const STS_ENDPOINT = 'https://sts.googleapis.com/v1/token';
const IAM_CREDENTIALS_ENDPOINT = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';
const PRACTICE_RANGES = [
  "'Practice Departures'!A5:M1005",
  "'Practice Bookings'!A5:L1005",
  "'Audit Log'!A5:H1005",
] as const;

const DEPARTURE_HEADERS = [
  'PracticeDepartureID', 'ProductCode', 'ServiceDate', 'MealOption', 'RetailBoatCode',
  'CapacityLimit', 'SeriesConfirmed', 'SeriesBookingCode', 'SeriesBoatCode',
  'PracticeStatus', 'CreatedByAlias', 'CreatedAtUTC', 'UpdatedAtUTC',
] as const;
const BOOKING_HEADERS = [
  'PracticeBookingID', 'PracticeDepartureID', 'SourceType', 'CustomerCategory', 'BookingMode',
  'ProductCode', 'ServiceDate', 'PassengerCount', 'BookingStatus', 'CreatedByAlias',
  'CreatedAtUTC', 'UpdatedAtUTC',
] as const;
const AUDIT_HEADERS = [
  'EventID', 'EntityType', 'EntityID', 'EventType', 'ActorAlias', 'OccurredAtUTC', 'Result', 'DetailsNonPII',
] as const;

export type PracticeProductCode = 'CCHL' | 'CCHO';
export type PracticeBookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
export type PracticeSourceType = 'TA_DMC' | 'WEBSITE' | 'SALES_MANUAL';
export type PracticeCustomerCategory = 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED';
export type PracticeBookingMode = 'SIC' | 'PRIVATE' | 'CHARTER';

export interface PracticeDeparture {
  id: string;
  productCode: PracticeProductCode;
  date: string;
  mealOption: 'WITH_LUNCH' | 'NO_LUNCH';
  retailBoatCode: string;
  capacity: number;
  seriesConfirmed: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  practiceStatus: 'DRAFT' | 'READY' | 'ARCHIVED';
  confirmedPax: number;
  remainingSeats: number;
}

export interface PracticeBooking {
  id: string;
  departureId: string;
  sourceType: PracticeSourceType;
  customerCategory: PracticeCustomerCategory;
  bookingMode: PracticeBookingMode;
  productCode: PracticeProductCode;
  date: string;
  passengerCount: number;
  status: PracticeBookingStatus;
}

export interface PracticeAuditEvent {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  occurredAt: string;
  result: string;
  details: string;
}

export interface PracticeSnapshot {
  departures: PracticeDeparture[];
  bookings: PracticeBooking[];
  auditEvents: PracticeAuditEvent[];
  syncedAt: string;
}

export class PracticeStoreError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'PracticeStoreError';
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new PracticeStoreError(`Missing required environment variable: ${name}`, 503, 'PRACTICE_NOT_CONFIGURED');
  return value;
}

async function getPracticeAccessToken(): Promise<string> {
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
  if (!exchangeResponse.ok) throw new PracticeStoreError(`Google identity exchange failed with HTTP ${exchangeResponse.status}`, 503, 'PRACTICE_IDENTITY_FAILED');
  const exchangePayload = await exchangeResponse.json() as { access_token?: string };
  if (!exchangePayload.access_token) throw new PracticeStoreError('Google identity exchange returned no token', 503, 'PRACTICE_IDENTITY_FAILED');

  const impersonationUrl = `${IAM_CREDENTIALS_ENDPOINT}/${encodeURIComponent(serviceAccountEmail)}:generateAccessToken`;
  const impersonationResponse = await fetch(impersonationUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${exchangePayload.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ scope: [SHEETS_SCOPE], lifetime: '3600s' }),
    cache: 'no-store',
  });
  if (!impersonationResponse.ok) throw new PracticeStoreError(`Google service-account impersonation failed with HTTP ${impersonationResponse.status}`, 503, 'PRACTICE_IDENTITY_FAILED');
  const impersonationPayload = await impersonationResponse.json() as { accessToken?: string };
  if (!impersonationPayload.accessToken) throw new PracticeStoreError('Google service-account impersonation returned no token', 503, 'PRACTICE_IDENTITY_FAILED');
  return impersonationPayload.accessToken;
}

function practiceSheetId(): string {
  return requiredEnv('OPS_PRACTICE_SHEET_ID');
}

type ValueRange = { values?: unknown[][] };

async function readPracticeRanges(): Promise<ValueRange[]> {
  const spreadsheetId = practiceSheetId();
  const accessToken = await getPracticeAccessToken();
  const query = new URLSearchParams({ majorDimension: 'ROWS' });
  for (const range of PRACTICE_RANGES) query.append('ranges', range);
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query.toString()}`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' },
  );
  if (!response.ok) throw new PracticeStoreError(`Practice workbook read failed with HTTP ${response.status}`, 503, 'PRACTICE_READ_FAILED');
  const payload = await response.json() as { valueRanges?: ValueRange[] };
  return payload.valueRanges ?? [];
}

function checkHeaders(actual: unknown[] | undefined, expected: readonly string[], tab: string): void {
  if (!actual || expected.some((header, index) => actual[index] !== header)) {
    throw new PracticeStoreError(`Practice workbook schema mismatch in ${tab}`, 503, 'PRACTICE_SCHEMA_MISMATCH');
  }
}

function nonEmptyRows(range: ValueRange | undefined): unknown[][] {
  return (range?.values ?? []).slice(1).filter(row => row.some(value => value !== '' && value !== null && value !== undefined));
}

function stringCell(row: unknown[], index: number): string {
  const value = row[index];
  return value === null || value === undefined ? '' : String(value).trim();
}

function numberCell(row: unknown[], index: number): number {
  const value = Number(row[index]);
  return Number.isFinite(value) ? value : 0;
}

function booleanCell(row: unknown[], index: number): boolean {
  const value = row[index];
  return value === true || String(value).toLowerCase() === 'true';
}

function asProduct(value: string): PracticeProductCode {
  return value === 'CCHO' ? 'CCHO' : 'CCHL';
}

function asStatus(value: string): PracticeBookingStatus {
  if (['NEW_REQUEST', 'PENDING', 'CONFIRMED', 'CANCELLED', 'DONE'].includes(value)) return value as PracticeBookingStatus;
  return 'NEW_REQUEST';
}

function asSource(value: string): PracticeSourceType {
  if (['TA_DMC', 'WEBSITE', 'SALES_MANUAL'].includes(value)) return value as PracticeSourceType;
  return 'SALES_MANUAL';
}

function asCategory(value: string): PracticeCustomerCategory {
  if (['B2B', 'B2C', 'B2B2C', 'UNCLASSIFIED'].includes(value)) return value as PracticeCustomerCategory;
  return 'UNCLASSIFIED';
}

function asMode(value: string): PracticeBookingMode {
  if (['SIC', 'PRIVATE', 'CHARTER'].includes(value)) return value as PracticeBookingMode;
  return 'SIC';
}

function mapDeparture(row: unknown[]): PracticeDeparture {
  return {
    id: stringCell(row, 0),
    productCode: asProduct(stringCell(row, 1)),
    date: stringCell(row, 2),
    mealOption: stringCell(row, 3) === 'NO_LUNCH' ? 'NO_LUNCH' : 'WITH_LUNCH',
    retailBoatCode: stringCell(row, 4),
    capacity: Math.min(30, Math.max(0, numberCell(row, 5))),
    seriesConfirmed: booleanCell(row, 6),
    seriesBookingCode: stringCell(row, 7),
    seriesBoatCode: stringCell(row, 8),
    practiceStatus: stringCell(row, 9) === 'ARCHIVED' ? 'ARCHIVED' : stringCell(row, 9) === 'READY' ? 'READY' : 'DRAFT',
    confirmedPax: 0,
    remainingSeats: 0,
  };
}

function mapBooking(row: unknown[]): PracticeBooking {
  return {
    id: stringCell(row, 0),
    departureId: stringCell(row, 1),
    sourceType: asSource(stringCell(row, 2)),
    customerCategory: asCategory(stringCell(row, 3)),
    bookingMode: asMode(stringCell(row, 4)),
    productCode: asProduct(stringCell(row, 5)),
    date: stringCell(row, 6),
    passengerCount: Math.max(0, numberCell(row, 7)),
    status: asStatus(stringCell(row, 8)),
  };
}

function mapAudit(row: unknown[]): PracticeAuditEvent {
  return {
    id: stringCell(row, 0),
    entityType: stringCell(row, 1),
    entityId: stringCell(row, 2),
    eventType: stringCell(row, 3),
    occurredAt: stringCell(row, 5),
    result: stringCell(row, 6),
    details: stringCell(row, 7),
  };
}

export async function getPracticeSnapshot(): Promise<PracticeSnapshot> {
  const ranges = await readPracticeRanges();
  checkHeaders(ranges[0]?.values?.[0], DEPARTURE_HEADERS, 'Practice Departures');
  checkHeaders(ranges[1]?.values?.[0], BOOKING_HEADERS, 'Practice Bookings');
  checkHeaders(ranges[2]?.values?.[0], AUDIT_HEADERS, 'Audit Log');
  const bookings = nonEmptyRows(ranges[1]).map(mapBooking);
  const departures = nonEmptyRows(ranges[0]).map(mapDeparture).map(departure => {
    const confirmedPax = bookings
      .filter(booking => booking.departureId === departure.id && booking.status === 'CONFIRMED')
      .reduce((sum, booking) => sum + booking.passengerCount, 0);
    return { ...departure, confirmedPax, remainingSeats: Math.max(0, departure.capacity - confirmedPax) };
  });
  const auditEvents = nonEmptyRows(ranges[2]).map(mapAudit).slice(-150).reverse();
  return { departures, bookings, auditEvents, syncedAt: new Date().toISOString() };
}

function cell(value: string | number | boolean): { userEnteredValue: Record<string, string | number | boolean> } {
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: value } };
}

type AppendRow = { sheetId: number; values: Array<string | number | boolean> };

async function appendRows(rows: AppendRow[]): Promise<void> {
  const spreadsheetId = practiceSheetId();
  const accessToken = await getPracticeAccessToken();
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: rows.map(row => ({
        appendCells: {
          sheetId: row.sheetId,
          rows: [{ values: row.values.map(cell) }],
          fields: 'userEnteredValue',
        },
      })),
      includeSpreadsheetInResponse: false,
    }),
    cache: 'no-store',
  });
  if (!response.ok) throw new PracticeStoreError(`Practice workbook write failed with HTTP ${response.status}`, 503, 'PRACTICE_WRITE_FAILED');
}

function makeAudit(entityType: string, entityId: string, eventType: string, occurredAt: string, details: string): AppendRow {
  return {
    sheetId: 1289693594,
    values: [
      `PRACTICE-E-${randomUUID()}`, entityType, entityId, eventType,
      'SGRS_STAFF', occurredAt, 'OK', details,
    ],
  };
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export interface CreatePracticeDepartureInput {
  productCode: PracticeProductCode;
  date: string;
  retailBoatCode: string;
  capacity: number;
  seriesConfirmed: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
}

export async function createPracticeDeparture(input: CreatePracticeDepartureInput): Promise<PracticeDeparture> {
  const expectedMeal = input.productCode === 'CCHO' ? 'NO_LUNCH' : 'WITH_LUNCH';
  const retailBoatCode = input.retailBoatCode.trim();
  const seriesBookingCode = input.seriesBookingCode.trim();
  const seriesBoatCode = input.seriesBoatCode.trim();
  if (!validDate(input.date)) throw new PracticeStoreError('Ngày đi không hợp lệ', 400, 'INVALID_DATE');
  if (!retailBoatCode || retailBoatCode.length > 40) throw new PracticeStoreError('Mã tàu retail không hợp lệ', 400, 'INVALID_RETAIL_BOAT');
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 30) throw new PracticeStoreError('Capacity phải từ 1 đến 30', 400, 'INVALID_CAPACITY');
  if (input.productCode === 'CCHO') {
    if (!input.seriesConfirmed) throw new PracticeStoreError('No Lunch chỉ được tạo khi có Series Confirmed', 409, 'NO_LUNCH_NEEDS_SERIES');
    if (!seriesBookingCode.startsWith('PRACTICE-')) throw new PracticeStoreError('Series code trong sandbox phải bắt đầu bằng PRACTICE-', 400, 'INVALID_SERIES_CODE');
    if (!seriesBoatCode || seriesBoatCode.toLowerCase() === retailBoatCode.toLowerCase()) throw new PracticeStoreError('Tàu Series và tàu retail phải tách riêng cho No Lunch', 409, 'BOATS_MUST_DIFFER');
  }
  if (input.seriesConfirmed && (!seriesBookingCode.startsWith('PRACTICE-') || !seriesBoatCode)) {
    throw new PracticeStoreError('Series Confirmed cần mã thử PRACTICE- và tàu Series', 400, 'SERIES_FIELDS_REQUIRED');
  }

  const snapshot = await getPracticeSnapshot();
  if (snapshot.departures.some(row => row.date === input.date && row.practiceStatus !== 'ARCHIVED')) {
    throw new PracticeStoreError('Ngày này đã có lựa chọn retail trong sandbox', 409, 'DATE_ALREADY_HAS_RETAIL');
  }
  const id = `PRACTICE-D-${randomUUID()}`;
  const now = new Date().toISOString();
  const departure: PracticeDeparture = {
    id,
    productCode: input.productCode,
    date: input.date,
    mealOption: expectedMeal,
    retailBoatCode,
    capacity: input.capacity,
    seriesConfirmed: input.seriesConfirmed,
    seriesBookingCode: input.seriesConfirmed ? seriesBookingCode : '',
    seriesBoatCode: input.seriesConfirmed ? seriesBoatCode : '',
    practiceStatus: 'DRAFT',
    confirmedPax: 0,
    remainingSeats: input.capacity,
  };
  await appendRows([
    {
      sheetId: 309183190,
      values: [id, input.productCode, input.date, expectedMeal, retailBoatCode, input.capacity, input.seriesConfirmed, departure.seriesBookingCode, departure.seriesBoatCode, 'DRAFT', 'SGRS_STAFF', now, now],
    },
    makeAudit('DEPARTURE', id, 'CREATED', now, JSON.stringify({ productCode: input.productCode, date: input.date, mealOption: expectedMeal, capacity: input.capacity })),
  ]);
  return departure;
}

export interface CreatePracticeBookingInput {
  departureId: string;
  sourceType: PracticeSourceType;
  customerCategory: PracticeCustomerCategory;
  bookingMode: PracticeBookingMode;
  productCode: PracticeProductCode;
  date: string;
  passengerCount: number;
  status: PracticeBookingStatus;
}

export async function createPracticeBooking(input: CreatePracticeBookingInput): Promise<PracticeBooking> {
  if (!validDate(input.date)) throw new PracticeStoreError('Ngày đi không hợp lệ', 400, 'INVALID_DATE');
  if (!Number.isInteger(input.passengerCount) || input.passengerCount < 1 || input.passengerCount > 30) throw new PracticeStoreError('Số khách phải từ 1 đến 30', 400, 'INVALID_PAX');
  const snapshot = await getPracticeSnapshot();
  let departure: PracticeDeparture | undefined;
  if (input.bookingMode === 'SIC') {
    departure = snapshot.departures.find(row => row.id === input.departureId);
    if (!departure || departure.practiceStatus === 'ARCHIVED') throw new PracticeStoreError('Chọn một chuyến retail đang có trong sandbox', 404, 'PRACTICE_DEPARTURE_NOT_FOUND');
    if (departure.productCode !== input.productCode || departure.date !== input.date) throw new PracticeStoreError('Sản phẩm hoặc ngày không khớp chuyến retail đã chọn', 409, 'DEPARTURE_MISMATCH');
    if (input.status === 'CONFIRMED' && departure.confirmedPax + input.passengerCount > departure.capacity) {
      throw new PracticeStoreError('Booking này vượt capacity demo của tàu retail', 409, 'PRACTICE_CAPACITY_EXCEEDED');
    }
  } else if (input.status === 'CONFIRMED') {
    throw new PracticeStoreError('Private và Charter cần bước phân bổ Ops riêng trước khi xác nhận. Hãy giữ request ở New Request hoặc Pending trong bài luyện tập này.', 409, 'PRIVATE_CHARTER_NEEDS_OPS_ALLOCATION');
  }

  const id = `PRACTICE-B-${randomUUID()}`;
  const now = new Date().toISOString();
  const booking: PracticeBooking = {
    id,
    departureId: input.bookingMode === 'SIC' ? input.departureId : '',
    sourceType: input.sourceType,
    customerCategory: input.customerCategory,
    bookingMode: input.bookingMode,
    productCode: input.productCode,
    date: input.date,
    passengerCount: input.passengerCount,
    status: input.status,
  };
  await appendRows([
    {
      sheetId: 1830538439,
      values: [id, booking.departureId, input.sourceType, input.customerCategory, input.bookingMode, input.productCode, input.date, input.passengerCount, input.status, 'SGRS_STAFF', now, now],
    },
    makeAudit('BOOKING', id, 'CREATED', now, JSON.stringify({ sourceType: input.sourceType, bookingMode: input.bookingMode, productCode: input.productCode, date: input.date, passengerCount: input.passengerCount, status: input.status })),
  ]);
  return booking;
}
