import 'server-only';
import { randomUUID } from 'node:crypto';
import { getVercelOidcToken } from '@vercel/oidc';

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const STS_ENDPOINT = 'https://sts.googleapis.com/v1/token';
const IAM_CREDENTIALS_ENDPOINT = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';
const PILOT_RANGES = [
  "'Pilot Departures'!A5:Q1005",
  "'Pilot Bookings'!A5:V1005",
  "'Audit Log'!A5:H1005",
] as const;

const DEPARTURE_HEADERS = [
  'PilotDepartureID', 'ProductCode', 'ServiceDate', 'DepartureTime', 'MealOption',
  'AllocationMode', 'BoatCode', 'CapacityLimit', 'HasConfirmedSeries', 'SeriesBookingCode',
  'SeriesBoatCode', 'AllocationStatus', 'SourceTourCode', 'ExcelSyncStatus',
  'CreatedByAlias', 'CreatedAtUTC', 'UpdatedAtUTC',
] as const;
const BOOKING_HEADERS = [
  'PortalBookingID', 'RecordVersion', 'SourceSystem', 'SourceBookingRef', 'SourceCategory',
  'CustomerType', 'OperatingModeRaw', 'OperatingMode', 'ProductCode', 'BookingSegment',
  'BookingStatus', 'PassengerCount', 'ServiceDate', 'DepartureTime', 'OPEHandoverStatus',
  'HandoverDate', 'TourCode', 'BoatType', 'ExcelSyncStatus', 'CreatedByAlias',
  'CreatedAtUTC', 'UpdatedAtUTC',
] as const;
const AUDIT_HEADERS = [
  'EventID', 'EntityType', 'EntityID', 'EventType', 'ActorAlias', 'OccurredAtUTC', 'Result', 'DetailsNonPII',
] as const;

export type PilotProductCode = 'CCBD' | 'CCHL' | 'CCHO' | 'VSTA';
export type PilotBookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
export type PilotSourceSystem = 'SALES' | 'WEBSITE' | 'MANUAL';
export type PilotCustomerCategory = 'TA/DMC' | 'OTA' | 'Corporate' | 'Overseas Agent' | 'Concierge/Affiliates' | 'Khách lẻ' | 'Unclassified';
export type PilotBookingSegment = 'SERIES' | 'NON_SERIES' | 'UNCLASSIFIED';
export type PilotOperatingMode = 'SIC' | 'PRIVATE_OR_CHARTER' | 'FAM' | 'INTERNAL' | 'SIC_FAM' | 'UNCLASSIFIED';
export type PilotExcelSyncStatus = 'NOT_COPIED' | 'COPIED' | 'MATCHED' | 'MISMATCH';
export type PilotHandoverStatus = 'PENDING' | 'HANDED_OVER';
export type PilotAllocationMode = 'RETAIL' | 'SERIES_PRIVATE' | 'CHARTER' | 'OTHER';
export type PilotAllocationStatus = 'DRAFT' | 'CONFIRMED' | 'REVIEW_REQUIRED' | 'CLOSED';

export interface PilotBooking {
  id: string;
  version: number;
  sourceSystem: PilotSourceSystem;
  sourceBookingRef: string;
  sourceCategory: PilotCustomerCategory;
  customerType: 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED';
  operatingModeRaw: string;
  operatingMode: PilotOperatingMode;
  productCode: PilotProductCode;
  bookingSegment: PilotBookingSegment;
  status: PilotBookingStatus;
  passengerCount: number;
  serviceDate: string;
  departureTime: string;
  handoverStatus: PilotHandoverStatus;
  handoverDate: string;
  tourCode: string;
  boatType: string;
  excelSyncStatus: PilotExcelSyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PilotDeparture {
  id: string;
  productCode: PilotProductCode;
  serviceDate: string;
  departureTime: string;
  mealOption: 'WITH_LUNCH' | 'NO_LUNCH' | '';
  allocationMode: PilotAllocationMode;
  boatCode: string;
  capacityLimit: number;
  hasConfirmedSeries: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  allocationStatus: PilotAllocationStatus;
  sourceTourCode: string;
  excelSyncStatus: PilotExcelSyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PilotAuditEvent {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  occurredAt: string;
  result: string;
  details: string;
}

export interface PilotSnapshot {
  bookings: PilotBooking[];
  departures: PilotDeparture[];
  auditEvents: PilotAuditEvent[];
  syncedAt: string;
}

export class LivePilotStoreError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'LivePilotStoreError';
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new LivePilotStoreError(`Missing required environment variable: ${name}`, 503, 'PILOT_NOT_CONFIGURED');
  return value;
}

async function getPilotAccessToken(): Promise<string> {
  const subjectToken = await getVercelOidcToken();
  const audience = requiredEnv('OPS_GCP_WIF_AUDIENCE');
  const serviceAccountEmail = requiredEnv('OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL');
  const exchange = await fetch(STS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      audience,
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      subject_token: subjectToken,
      scope: CLOUD_PLATFORM_SCOPE,
    }),
    cache: 'no-store',
  });
  if (!exchange.ok) throw new LivePilotStoreError(`Google identity exchange failed with HTTP ${exchange.status}`, 503, 'PILOT_IDENTITY_FAILED');
  const exchangePayload = await exchange.json() as { access_token?: string };
  if (!exchangePayload.access_token) throw new LivePilotStoreError('Google identity exchange returned no token', 503, 'PILOT_IDENTITY_FAILED');
  const impersonation = await fetch(`${IAM_CREDENTIALS_ENDPOINT}/${encodeURIComponent(serviceAccountEmail)}:generateAccessToken`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${exchangePayload.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: [SHEETS_SCOPE], lifetime: '3600s' }),
    cache: 'no-store',
  });
  if (!impersonation.ok) throw new LivePilotStoreError(`Google service-account impersonation failed with HTTP ${impersonation.status}`, 503, 'PILOT_IDENTITY_FAILED');
  const impersonationPayload = await impersonation.json() as { accessToken?: string };
  if (!impersonationPayload.accessToken) throw new LivePilotStoreError('Google service-account impersonation returned no token', 503, 'PILOT_IDENTITY_FAILED');
  return impersonationPayload.accessToken;
}

type ValueRange = { values?: unknown[][] };

async function readPilotRanges(): Promise<ValueRange[]> {
  const spreadsheetId = requiredEnv('OPS_LIVE_PILOT_SHEET_ID');
  const accessToken = await getPilotAccessToken();
  const query = new URLSearchParams({ majorDimension: 'ROWS' });
  for (const range of PILOT_RANGES) query.append('ranges', range);
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new LivePilotStoreError(`Live pilot workbook read failed with HTTP ${response.status}`, 503, 'PILOT_READ_FAILED');
  const payload = await response.json() as { valueRanges?: ValueRange[] };
  return payload.valueRanges ?? [];
}

function checkHeaders(actual: unknown[] | undefined, expected: readonly string[], tab: string): void {
  if (!actual || expected.some((header, index) => actual[index] !== header)) {
    throw new LivePilotStoreError(`Pilot workbook schema mismatch in ${tab}`, 503, 'PILOT_SCHEMA_MISMATCH');
  }
}

function rowsAfterHeader(range: ValueRange | undefined): unknown[][] {
  return (range?.values ?? []).slice(1).filter(row => row.some(value => value !== '' && value !== null && value !== undefined));
}

function str(row: unknown[], index: number): string {
  return row[index] === undefined || row[index] === null ? '' : String(row[index]).trim();
}

function num(row: unknown[], index: number): number {
  const value = Number(row[index]);
  return Number.isFinite(value) ? value : 0;
}

function bool(row: unknown[], index: number): boolean {
  return row[index] === true || String(row[index]).toLowerCase() === 'true';
}

function productCode(value: string): PilotProductCode {
  return ['CCBD', 'CCHL', 'CCHO', 'VSTA'].includes(value) ? value as PilotProductCode : 'CCBD';
}

function bookingStatus(value: string): PilotBookingStatus {
  return ['NEW_REQUEST', 'PENDING', 'CONFIRMED', 'CANCELLED', 'DONE'].includes(value) ? value as PilotBookingStatus : 'NEW_REQUEST';
}

function category(value: string): PilotCustomerCategory {
  return ['TA/DMC', 'OTA', 'Corporate', 'Overseas Agent', 'Concierge/Affiliates', 'Khách lẻ'].includes(value) ? value as PilotCustomerCategory : 'Unclassified';
}

function customerType(value: PilotCustomerCategory): PilotBooking['customerType'] {
  if (['TA/DMC', 'Corporate', 'Overseas Agent'].includes(value)) return 'B2B';
  if (value === 'Khách lẻ') return 'B2C';
  if (['OTA', 'Concierge/Affiliates'].includes(value)) return 'B2B2C';
  return 'UNCLASSIFIED';
}

function operatingMode(raw: string): PilotOperatingMode {
  if (raw === 'SIC') return 'SIC';
  if (raw === 'Charter/Private') return 'PRIVATE_OR_CHARTER';
  if (raw === 'FAM') return 'FAM';
  if (raw === 'Nội bộ') return 'INTERNAL';
  if (raw === 'SIC, FAM') return 'SIC_FAM';
  return 'UNCLASSIFIED';
}

function excelSyncStatus(value: string): PilotExcelSyncStatus {
  return ['NOT_COPIED', 'COPIED', 'MATCHED', 'MISMATCH'].includes(value) ? value as PilotExcelSyncStatus : 'NOT_COPIED';
}

function mapBooking(row: unknown[]): PilotBooking {
  const sourceCategory = category(str(row, 4));
  return {
    id: str(row, 0), version: Math.max(1, num(row, 1)),
    sourceSystem: ['SALES', 'WEBSITE', 'MANUAL'].includes(str(row, 2)) ? str(row, 2) as PilotSourceSystem : 'MANUAL',
    sourceBookingRef: str(row, 3), sourceCategory, customerType: customerType(sourceCategory),
    operatingModeRaw: str(row, 6), operatingMode: operatingMode(str(row, 6)),
    productCode: productCode(str(row, 8)),
    bookingSegment: ['SERIES', 'NON_SERIES'].includes(str(row, 9)) ? str(row, 9) as PilotBookingSegment : 'UNCLASSIFIED',
    status: bookingStatus(str(row, 10)), passengerCount: Math.max(0, num(row, 11)),
    serviceDate: str(row, 12), departureTime: str(row, 13),
    handoverStatus: str(row, 14) === 'HANDED_OVER' ? 'HANDED_OVER' : 'PENDING',
    handoverDate: str(row, 15), tourCode: str(row, 16), boatType: str(row, 17),
    excelSyncStatus: excelSyncStatus(str(row, 18)), createdAt: str(row, 20), updatedAt: str(row, 21),
  };
}

function allocationMode(value: string): PilotAllocationMode {
  return ['RETAIL', 'SERIES_PRIVATE', 'CHARTER', 'OTHER'].includes(value) ? value as PilotAllocationMode : 'OTHER';
}

function allocationStatus(value: string): PilotAllocationStatus {
  return ['DRAFT', 'CONFIRMED', 'REVIEW_REQUIRED', 'CLOSED'].includes(value) ? value as PilotAllocationStatus : 'DRAFT';
}

function mapDeparture(row: unknown[]): PilotDeparture {
  const product = productCode(str(row, 1));
  return {
    id: str(row, 0), productCode: product, serviceDate: str(row, 2), departureTime: str(row, 3),
    mealOption: str(row, 4) === 'NO_LUNCH' ? 'NO_LUNCH' : product === 'CCHL' ? 'WITH_LUNCH' : '',
    allocationMode: allocationMode(str(row, 5)), boatCode: str(row, 6), capacityLimit: Math.min(30, Math.max(0, num(row, 7))),
    hasConfirmedSeries: bool(row, 8), seriesBookingCode: str(row, 9), seriesBoatCode: str(row, 10),
    allocationStatus: allocationStatus(str(row, 11)), sourceTourCode: str(row, 12),
    excelSyncStatus: excelSyncStatus(str(row, 13)), createdAt: str(row, 15), updatedAt: str(row, 16),
  };
}

function mapAudit(row: unknown[]): PilotAuditEvent {
  return { id: str(row, 0), entityType: str(row, 1), entityId: str(row, 2), eventType: str(row, 3), occurredAt: str(row, 5), result: str(row, 6), details: str(row, 7) };
}

export async function getLivePilotSnapshot(): Promise<PilotSnapshot> {
  const ranges = await readPilotRanges();
  checkHeaders(ranges[0]?.values?.[0], DEPARTURE_HEADERS, 'Pilot Departures');
  checkHeaders(ranges[1]?.values?.[0], BOOKING_HEADERS, 'Pilot Bookings');
  checkHeaders(ranges[2]?.values?.[0], AUDIT_HEADERS, 'Audit Log');
  const departures = rowsAfterHeader(ranges[0]).map(mapDeparture);
  const bookings = rowsAfterHeader(ranges[1]).map(mapBooking);
  const auditEvents = rowsAfterHeader(ranges[2]).map(mapAudit).slice(-200).reverse();
  return { bookings, departures, auditEvents, syncedAt: new Date().toISOString() };
}

function sheetCell(value: string | number | boolean): { userEnteredValue: Record<string, string | number | boolean> } {
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: value } };
}

type SheetAppend = { sheetId: number; values: Array<string | number | boolean> };

async function sendBatchUpdate(requests: Array<Record<string, unknown>>): Promise<void> {
  const accessToken = await getPilotAccessToken();
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(requiredEnv('OPS_LIVE_PILOT_SHEET_ID'))}:batchUpdate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests, includeSpreadsheetInResponse: false }),
    cache: 'no-store',
  });
  if (!response.ok) throw new LivePilotStoreError(`Live pilot workbook write failed with HTTP ${response.status}`, 503, 'PILOT_WRITE_FAILED');
}

function appendRow(row: SheetAppend): Record<string, unknown> {
  return { appendCells: { sheetId: row.sheetId, rows: [{ values: row.values.map(sheetCell) }], fields: 'userEnteredValue' } };
}

function auditRow(entityType: string, entityId: string, eventType: string, occurredAt: string, details: string, actorAlias: string): SheetAppend {
  return { sheetId: 41110167, values: [`PILOT-E-${randomUUID()}`, entityType, entityId, eventType, actorAlias, occurredAt, 'OK', details] };
}

function validDate(value: string, optional = false): boolean {
  if (!value) return optional;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateBooking(input: CreatePilotBookingInput): void {
  if (!['CCBD', 'CCHL', 'CCHO', 'VSTA'].includes(input.productCode)) throw new LivePilotStoreError('Product code chưa được duyệt cho pilot', 400, 'INVALID_PRODUCT');
  if (!input.sourceBookingRef.trim() && input.sourceSystem !== 'MANUAL') throw new LivePilotStoreError('Sales và Website cần mã Booking Code hoặc OrderID hiện có', 400, 'SOURCE_REF_REQUIRED');
  if (!validDate(input.serviceDate, true) || !validDate(input.handoverDate, true)) throw new LivePilotStoreError('Ngày đi hoặc ngày handover không hợp lệ', 400, 'INVALID_DATE');
  if (!Number.isInteger(input.passengerCount) || input.passengerCount < 0 || input.passengerCount > 999) throw new LivePilotStoreError('Số hành khách phải từ 0 đến 999', 400, 'INVALID_PAX');
  if (input.status === 'CONFIRMED' && (!input.serviceDate || input.passengerCount < 1)) throw new LivePilotStoreError('Booking Confirmed cần ngày đi và ít nhất một hành khách', 400, 'CONFIRMED_FIELDS_REQUIRED');
  if (input.handoverStatus === 'HANDED_OVER' && (!input.handoverDate || !input.tourCode.trim())) throw new LivePilotStoreError('Handover hoàn tất cần ngày handover và Tour Code', 400, 'HANDOVER_FIELDS_REQUIRED');
}

export interface CreatePilotBookingInput {
  sourceSystem: PilotSourceSystem;
  sourceBookingRef: string;
  sourceCategory: PilotCustomerCategory;
  operatingModeRaw: string;
  productCode: PilotProductCode;
  bookingSegment: PilotBookingSegment;
  status: PilotBookingStatus;
  passengerCount: number;
  serviceDate: string;
  departureTime: string;
  handoverStatus: PilotHandoverStatus;
  handoverDate: string;
  tourCode: string;
  boatType: string;
  excelSyncStatus: PilotExcelSyncStatus;
}

function bookingValues(id: string, version: number, input: CreatePilotBookingInput, createdAt: string, updatedAt: string): Array<string | number | boolean> {
  return [
    id, version, input.sourceSystem, input.sourceBookingRef.trim(), input.sourceCategory,
    customerType(input.sourceCategory), input.operatingModeRaw, operatingMode(input.operatingModeRaw),
    input.productCode, input.bookingSegment, input.status, input.passengerCount,
    input.serviceDate, input.departureTime, input.handoverStatus, input.handoverDate,
    input.tourCode.trim(), input.boatType.trim(), input.excelSyncStatus, 'SGRS_STAFF', createdAt, updatedAt,
  ];
}

function rowData(values: Array<string | number | boolean>) {
  return { values: values.map(sheetCell) };
}

export async function createPilotBooking(input: CreatePilotBookingInput, actorAlias = 'SGRS_STAFF'): Promise<PilotBooking> {
  validateBooking(input);
  const snapshot = await getLivePilotSnapshot();
  if (input.sourceBookingRef.trim() && snapshot.bookings.some(row => row.sourceSystem === input.sourceSystem && row.sourceBookingRef.toLowerCase() === input.sourceBookingRef.trim().toLowerCase())) {
    throw new LivePilotStoreError('Mã nguồn này đã có trong ledger pilot. Mở hồ sơ hiện có để cập nhật.', 409, 'DUPLICATE_SOURCE_REF');
  }
  const id = `PILOT-B-${randomUUID()}`;
  const now = new Date().toISOString();
  const values = bookingValues(id, 1, input, now, now);
  await sendBatchUpdate([
    appendRow({ sheetId: 1904061687, values }),
    appendRow(auditRow('BOOKING', id, 'CREATED', now, JSON.stringify({ sourceSystem: input.sourceSystem, productCode: input.productCode, status: input.status, pax: input.passengerCount, serviceDate: input.serviceDate }), actorAlias)),
  ]);
  return mapBooking(values);
}

export interface UpdatePilotBookingInput extends CreatePilotBookingInput {
  id: string;
  expectedVersion: number;
}

export async function updatePilotBooking(input: UpdatePilotBookingInput, actorAlias = 'SGRS_STAFF'): Promise<PilotBooking> {
  validateBooking(input);
  const ranges = await readPilotRanges();
  checkHeaders(ranges[1]?.values?.[0], BOOKING_HEADERS, 'Pilot Bookings');
  const values = ranges[1]?.values ?? [];
  const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0] ?? '') === input.id);
  if (rowIndex < 1) throw new LivePilotStoreError('Pilot booking không tồn tại', 404, 'PILOT_BOOKING_NOT_FOUND');
  const current = mapBooking(values[rowIndex]);
  if (current.version !== input.expectedVersion) throw new LivePilotStoreError('Hồ sơ đã được cập nhật ở một phiên khác. Tải lại trước khi lưu.', 409, 'STALE_PILOT_BOOKING');
  if (input.sourceBookingRef.trim() && rowsAfterHeader(ranges[1]).some(row => String(row[0] ?? '') !== input.id && String(row[2] ?? '') === input.sourceSystem && String(row[3] ?? '').toLowerCase() === input.sourceBookingRef.trim().toLowerCase())) {
    throw new LivePilotStoreError('Mã nguồn này đã gắn với một hồ sơ pilot khác', 409, 'DUPLICATE_SOURCE_REF');
  }
  const now = new Date().toISOString();
  const nextValues = bookingValues(input.id, current.version + 1, input, current.createdAt, now);
  await sendBatchUpdate([
    { updateCells: { start: { sheetId: 1904061687, rowIndex: rowIndex + 4, columnIndex: 0 }, rows: [rowData(nextValues)], fields: 'userEnteredValue' } },
    appendRow(auditRow('BOOKING', input.id, 'UPDATED', now, JSON.stringify({ version: current.version + 1, status: input.status, pax: input.passengerCount, serviceDate: input.serviceDate, excelSyncStatus: input.excelSyncStatus }), actorAlias)),
  ]);
  return mapBooking(nextValues);
}

export interface PilotDepartureInput {
  productCode: PilotProductCode;
  serviceDate: string;
  departureTime: string;
  allocationMode: PilotAllocationMode;
  boatCode: string;
  capacityLimit: number;
  hasConfirmedSeries: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  allocationStatus: PilotAllocationStatus;
  sourceTourCode: string;
  excelSyncStatus: PilotExcelSyncStatus;
}

function departureValues(id: string, input: PilotDepartureInput, createdAt: string, updatedAt: string): Array<string | number | boolean> {
  const mealOption = input.productCode === 'CCHL' ? 'WITH_LUNCH' : input.productCode === 'CCHO' ? 'NO_LUNCH' : '';
  return [id, input.productCode, input.serviceDate, input.departureTime, mealOption, input.allocationMode, input.boatCode.trim(), input.capacityLimit, input.hasConfirmedSeries, input.seriesBookingCode.trim(), input.seriesBoatCode.trim(), input.allocationStatus, input.sourceTourCode.trim(), input.excelSyncStatus, 'SGRS_STAFF', createdAt, updatedAt];
}

function validateDeparture(input: PilotDepartureInput): void {
  if (!validDate(input.serviceDate)) throw new LivePilotStoreError('Ngày khởi hành không hợp lệ', 400, 'INVALID_DATE');
  if (!input.departureTime || !/^\d{2}:\d{2}$/.test(input.departureTime)) throw new LivePilotStoreError('Giờ khởi hành không hợp lệ', 400, 'INVALID_TIME');
  if (!input.boatCode.trim() && input.allocationStatus === 'CONFIRMED') throw new LivePilotStoreError('Allocation Confirmed cần mã tàu', 400, 'BOAT_REQUIRED');
  if (!Number.isInteger(input.capacityLimit) || input.capacityLimit < 1 || input.capacityLimit > 30) throw new LivePilotStoreError('Capacity tối đa là 30 khách', 400, 'INVALID_CAPACITY');
  if (input.productCode === 'CCHO' && input.allocationStatus === 'CONFIRMED') {
    if (!input.hasConfirmedSeries || !input.seriesBookingCode.trim()) throw new LivePilotStoreError('No Lunch chỉ được xác nhận khi có Series Confirmed', 409, 'NO_LUNCH_NEEDS_SERIES');
    if (!input.seriesBoatCode.trim() || input.seriesBoatCode.trim().toLowerCase() === input.boatCode.trim().toLowerCase()) throw new LivePilotStoreError('Tàu Series và tàu retail phải tách riêng cho No Lunch', 409, 'BOATS_MUST_DIFFER');
  }
}

export async function createPilotDeparture(input: PilotDepartureInput, actorAlias = 'SGRS_STAFF'): Promise<PilotDeparture> {
  validateDeparture(input);
  const snapshot = await getLivePilotSnapshot();
  if (input.allocationMode === 'RETAIL' && input.allocationStatus === 'CONFIRMED' && ['CCHL', 'CCHO'].includes(input.productCode) && snapshot.departures.some(row => row.serviceDate === input.serviceDate && row.allocationMode === 'RETAIL' && row.allocationStatus === 'CONFIRMED' && ['CCHL', 'CCHO'].includes(row.productCode))) {
    throw new LivePilotStoreError('Ngày này đã có một lựa chọn retail Củ Chi Confirmed trong ledger', 409, 'RETAIL_OPTION_ALREADY_CONFIRMED');
  }
  const id = `PILOT-D-${randomUUID()}`;
  const now = new Date().toISOString();
  const values = departureValues(id, input, now, now);
  await sendBatchUpdate([
    appendRow({ sheetId: 1942381237, values }),
    appendRow(auditRow('DEPARTURE', id, 'CREATED', now, JSON.stringify({ productCode: input.productCode, serviceDate: input.serviceDate, allocationMode: input.allocationMode, allocationStatus: input.allocationStatus, capacity: input.capacityLimit }), actorAlias)),
  ]);
  return mapDeparture(values);
}

export interface UpdatePilotDepartureInput extends PilotDepartureInput {
  id: string;
}

export async function updatePilotDeparture(input: UpdatePilotDepartureInput, actorAlias = 'SGRS_STAFF'): Promise<PilotDeparture> {
  validateDeparture(input);
  const ranges = await readPilotRanges();
  checkHeaders(ranges[0]?.values?.[0], DEPARTURE_HEADERS, 'Pilot Departures');
  const values = ranges[0]?.values ?? [];
  const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0] ?? '') === input.id);
  if (rowIndex < 1) throw new LivePilotStoreError('Pilot departure không tồn tại', 404, 'PILOT_DEPARTURE_NOT_FOUND');
  const current = mapDeparture(values[rowIndex]);
  if (input.allocationMode === 'RETAIL' && input.allocationStatus === 'CONFIRMED' && ['CCHL', 'CCHO'].includes(input.productCode) && rowsAfterHeader(ranges[0]).some(row => String(row[0] ?? '') !== input.id && String(row[2] ?? '') === input.serviceDate && String(row[5] ?? '') === 'RETAIL' && String(row[11] ?? '') === 'CONFIRMED' && ['CCHL', 'CCHO'].includes(String(row[1] ?? '')))) {
    throw new LivePilotStoreError('Ngày này đã có một lựa chọn retail Củ Chi Confirmed trong ledger', 409, 'RETAIL_OPTION_ALREADY_CONFIRMED');
  }
  const now = new Date().toISOString();
  const nextValues = departureValues(input.id, input, current.createdAt, now);
  await sendBatchUpdate([
    { updateCells: { start: { sheetId: 1942381237, rowIndex: rowIndex + 4, columnIndex: 0 }, rows: [rowData(nextValues)], fields: 'userEnteredValue' } },
    appendRow(auditRow('DEPARTURE', input.id, 'UPDATED', now, JSON.stringify({ productCode: input.productCode, serviceDate: input.serviceDate, allocationStatus: input.allocationStatus, capacity: input.capacityLimit }), actorAlias)),
  ]);
  return mapDeparture(nextValues);
}
