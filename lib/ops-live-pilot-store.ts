import 'server-only';
import { randomUUID } from 'node:crypto';
import { getVercelOidcToken } from '@vercel/oidc';
import { formatBookingCode, formatOpsTourCode, type BookingCodeMode, type BookingServiceTier, type BookingSourceChannel } from './booking-code';
import { customerCodeDirectory } from './customer-code-directory';

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const CLOUD_PLATFORM_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const STS_ENDPOINT = 'https://sts.googleapis.com/v1/token';
const IAM_CREDENTIALS_ENDPOINT = 'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts';
const PILOT_RANGES = [
  "'Pilot Departures'!A5:S1005",
  "'Pilot Bookings'!A5:AF1005",
  "'Audit Log'!A5:H1005",
] as const;

const DEPARTURE_HEADERS = [
  'PilotDepartureID', 'ProductCode', 'ServiceDate', 'DepartureTime', 'MealOption',
  'AllocationMode', 'BoatCode', 'CapacityLimit', 'HasConfirmedSeries', 'SeriesBookingCode',
  'SeriesBoatCode', 'AllocationStatus', 'SourceTourCode', 'ExcelSyncStatus',
  'CreatedByAlias', 'CreatedAtUTC', 'UpdatedAtUTC', 'BoatNote', 'SeriesBoatNote',
] as const;
const BOOKING_HEADERS = [
  'PortalBookingID', 'RecordVersion', 'SourceSystem', 'SourceBookingRef', 'SourceCategory',
  'CustomerType', 'OperatingModeRaw', 'OperatingMode', 'ProductCode', 'BookingSegment',
  'BookingStatus', 'PassengerCount', 'ServiceDate', 'DepartureTime', 'OPEHandoverStatus',
  'HandoverDate', 'TourCode', 'BoatType', 'ExcelSyncStatus', 'CreatedByAlias',
  'CreatedAtUTC', 'UpdatedAtUTC', 'BookingCode', 'SourceChannel', 'CustomerCode', 'ServiceTier',
  'BookingModeCode', 'CodeAllocationStatus', 'OpsBoatCode', 'RequestDate', 'ConfirmDate', 'BoatNote',
] as const;
const BOOKING_CODE_REGISTRY_HEADERS = [
  'Sequence', 'BookingCode', 'SourceChannel', 'ModeCode', 'ServiceTier', 'CustomerCode',
  'DepartureDate', 'ProductCode', 'PortalBookingID', 'AllocationStatus', 'CreatedAtUTC',
] as const;
const AUDIT_HEADERS = [
  'EventID', 'EntityType', 'EntityID', 'EventType', 'ActorAlias', 'OccurredAtUTC', 'Result', 'DetailsNonPII',
] as const;

export type PilotProductCode = 'CCBD' | 'CCHL' | 'CCHO' | 'VSTA' | 'SGRN';
export type PilotBookingStatus = 'NEW_REQUEST' | 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'DONE';
export type PilotSourceSystem = 'SALES' | 'WEBSITE' | 'PORTAL' | 'MANUAL';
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
  bookingCode: string;
  sourceChannel: BookingSourceChannel;
  customerCode: string;
  serviceTier: BookingServiceTier;
  codeMode: BookingCodeMode;
  codeAllocationStatus: 'ALLOCATED' | 'LEGACY' | 'PENDING';
  sourceCategory: PilotCustomerCategory;
  customerType: 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED';
  operatingModeRaw: string;
  operatingMode: PilotOperatingMode;
  productCode: PilotProductCode;
  bookingSegment: PilotBookingSegment;
  status: PilotBookingStatus;
  passengerCount: number;
  requestDate: string;
  confirmDate: string;
  serviceDate: string;
  departureTime: string;
  handoverStatus: PilotHandoverStatus;
  handoverDate: string;
  tourCode: string;
  boatCode: string;
  boatNote: string;
  /** Legacy column retained for old rows. New portal forms no longer collect boat type. */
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
  boatNote: string;
  capacityLimit: number;
  hasConfirmedSeries: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  seriesBoatNote: string;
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
  customerCodes: ReadonlyArray<{ name: string; category: string; id: string }>;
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

function bookingCodeRegistrySpreadsheetId(): string {
  return requiredEnv('OPS_BOOKING_CODE_REGISTRY_SHEET_ID');
}

function bookingCodeRegistrySheetId(): number {
  const configuredId = process.env.OPS_BOOKING_CODE_REGISTRY_TAB_ID?.trim();
  if (!configuredId) throw new LivePilotStoreError('Booking Code Registry tab ID is not configured', 503, 'BOOKING_CODE_REGISTRY_TAB_NOT_CONFIGURED');
  const parsed = Number(configuredId);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new LivePilotStoreError('Booking Code Registry tab ID is invalid', 503, 'BOOKING_CODE_REGISTRY_TAB_INVALID');
  return parsed;
}

async function getServiceAccountAccessToken(serviceAccountEmail: string): Promise<string> {
  const subjectToken = await getVercelOidcToken();
  const audience = requiredEnv('OPS_GCP_WIF_AUDIENCE');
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

async function getPilotAccessToken(): Promise<string> {
  return getServiceAccountAccessToken(requiredEnv('OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL'));
}

async function getRegistryAccessToken(): Promise<string> {
  return getServiceAccountAccessToken(requiredEnv('OPS_BOOKING_CODE_REGISTRY_SERVICE_ACCOUNT_EMAIL'));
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

/** Production website allocation reads the approved code registry tab only. */
async function readBookingCodeRegistry(): Promise<ValueRange> {
  const spreadsheetId = bookingCodeRegistrySpreadsheetId();
  const accessToken = await getRegistryAccessToken();
  const range = encodeURIComponent("'Booking Code Registry'!A1:K5000");
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}?majorDimension=ROWS`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (!response.ok) throw new LivePilotStoreError(`Booking Code Registry read failed with HTTP ${response.status}`, 503, 'BOOKING_CODE_REGISTRY_READ_FAILED');
  return await response.json() as ValueRange;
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
  return ['CCBD', 'CCHL', 'CCHO', 'VSTA', 'SGRN'].includes(value) ? value as PilotProductCode : 'CCBD';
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
    sourceSystem: ['SALES', 'WEBSITE', 'PORTAL', 'MANUAL'].includes(str(row, 2)) ? str(row, 2) as PilotSourceSystem : 'MANUAL',
    sourceBookingRef: str(row, 3), bookingCode: str(row, 22), sourceChannel: (['SALES', 'WEB', 'QR', 'OTA', 'CONCIERGE', 'OTHER'].includes(str(row, 23)) ? str(row, 23) : str(row, 2) === 'WEBSITE' ? 'WEB' : str(row, 2) === 'SALES' ? 'SALES' : 'OTHER') as BookingSourceChannel,
    customerCode: str(row, 24), serviceTier: (['EXE', 'LUX'].includes(str(row, 25)) ? str(row, 25) : '') as BookingServiceTier,
    codeMode: (['SIC', 'PRI', 'CHA'].includes(str(row, 26)) ? str(row, 26) : 'SIC') as BookingCodeMode,
    codeAllocationStatus: (['ALLOCATED', 'LEGACY', 'PENDING'].includes(str(row, 27)) ? str(row, 27) : 'LEGACY') as PilotBooking['codeAllocationStatus'],
    sourceCategory, customerType: customerType(sourceCategory),
    operatingModeRaw: str(row, 6), operatingMode: operatingMode(str(row, 6)),
    productCode: productCode(str(row, 8)),
    bookingSegment: ['SERIES', 'NON_SERIES'].includes(str(row, 9)) ? str(row, 9) as PilotBookingSegment : 'UNCLASSIFIED',
    status: bookingStatus(str(row, 10)), passengerCount: Math.max(0, num(row, 11)),
    requestDate: str(row, 29) || dateInVietnam(str(row, 20)), confirmDate: str(row, 30),
    serviceDate: str(row, 12), departureTime: str(row, 13),
    handoverStatus: str(row, 14) === 'HANDED_OVER' ? 'HANDED_OVER' : 'PENDING',
    handoverDate: str(row, 15), tourCode: str(row, 16), boatType: str(row, 17), boatCode: str(row, 28), boatNote: str(row, 31),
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
    boatNote: str(row, 17), seriesBoatNote: str(row, 18),
  };
}

function mapAudit(row: unknown[]): PilotAuditEvent {
  return { id: str(row, 0), entityType: str(row, 1), entityId: str(row, 2), eventType: str(row, 3), occurredAt: str(row, 5), result: str(row, 6), details: str(row, 7) };
}

export async function getLivePilotSnapshot(): Promise<PilotSnapshot> {
  const [ranges, registry] = await Promise.all([readPilotRanges(), readBookingCodeRegistry()]);
  checkHeaders(ranges[0]?.values?.[0], DEPARTURE_HEADERS, 'Pilot Departures');
  checkHeaders(ranges[1]?.values?.[0], BOOKING_HEADERS, 'Pilot Bookings');
  checkHeaders(ranges[2]?.values?.[0], AUDIT_HEADERS, 'Audit Log');
  checkHeaders(registry.values?.[0], BOOKING_CODE_REGISTRY_HEADERS, 'Booking Code Registry');
  const departures = rowsAfterHeader(ranges[0]).map(mapDeparture);
  const bookings = rowsAfterHeader(ranges[1]).map(mapBooking);
  const auditEvents = rowsAfterHeader(ranges[2]).map(mapAudit).slice(-200).reverse();
  return { bookings, departures, auditEvents, customerCodes: customerCodeDirectory, syncedAt: new Date().toISOString() };
}

function sheetCell(value: string | number | boolean): { userEnteredValue: Record<string, string | number | boolean> } {
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: value } };
}

type SheetAppend = { sheetId: number; values: Array<string | number | boolean> };

async function sendBatchUpdate(requests: Array<Record<string, unknown>>): Promise<void> {
  await sendSpreadsheetBatchUpdate(requiredEnv('OPS_LIVE_PILOT_SHEET_ID'), requests, await getPilotAccessToken());
}

async function sendRegistryBatchUpdate(requests: Array<Record<string, unknown>>): Promise<void> {
  await sendSpreadsheetBatchUpdate(bookingCodeRegistrySpreadsheetId(), requests, await getRegistryAccessToken());
}

async function sendSpreadsheetBatchUpdate(spreadsheetId: string, requests: Array<Record<string, unknown>>, accessToken: string): Promise<void> {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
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

function dateInVietnam(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

const APPROVED_BOAT_CODES = ['SGRS01', 'SGRS02', 'OTHER'] as const;
function validBoatCode(value: string, legacyBoatCode = ''): boolean {
  return value === '' || (APPROVED_BOAT_CODES as readonly string[]).includes(value) || (Boolean(legacyBoatCode) && value === legacyBoatCode);
}

function validateBooking(input: Omit<CreatePilotBookingInput, 'requestId'> & { requestId?: string }, requireRequestId = true, legacyBoatCode = ''): void {
  if (!['CCBD', 'CCHL', 'CCHO', 'VSTA', 'SGRN'].includes(input.productCode)) throw new LivePilotStoreError('Product code chưa được duyệt cho pilot', 400, 'INVALID_PRODUCT');
  if (input.sourceSystem !== 'PORTAL' && !input.sourceBookingRef.trim()) throw new LivePilotStoreError('Hồ sơ nhập từ hệ thống khác cần mã tham chiếu nguồn', 400, 'SOURCE_REF_REQUIRED');
  if (!validDate(input.requestDate) || !validDate(input.serviceDate) || !validDate(input.handoverDate, true)) throw new LivePilotStoreError('Ngày nhận request, khởi hành hoặc handover không hợp lệ', 400, 'INVALID_DATE');
  if (!validBoatCode(input.boatCode, legacyBoatCode)) throw new LivePilotStoreError('Chọn SGRS01, SGRS02 hoặc Other trong danh sách mã tàu', 400, 'INVALID_BOAT_CODE');
  if (input.boatNote.length > 120) throw new LivePilotStoreError('Ghi chú tàu tối đa 120 ký tự', 400, 'INVALID_BOAT_NOTE');
  if (!['SALES', 'WEB', 'QR', 'OTA', 'CONCIERGE', 'OTHER'].includes(input.sourceChannel)) throw new LivePilotStoreError('Kênh nguồn chưa hợp lệ', 400, 'INVALID_SOURCE_CHANNEL');
  if (!/^[A-Z0-9]{3}$/.test(input.customerCode)) throw new LivePilotStoreError('Chọn mã khách hàng 3 ký tự trong danh mục SGRS', 400, 'INVALID_CUSTOMER_CODE');
  if (!['', 'EXE', 'LUX'].includes(input.serviceTier)) throw new LivePilotStoreError('Gói dịch vụ chưa hợp lệ', 400, 'INVALID_SERVICE_TIER');
  if (!['SIC', 'PRI', 'CHA'].includes(input.codeMode)) throw new LivePilotStoreError('Mode của Booking Code chưa hợp lệ', 400, 'INVALID_BOOKING_MODE');
  if (input.operatingModeRaw === 'SIC' && input.codeMode !== 'SIC') throw new LivePilotStoreError('Operating mode SIC cần Booking Code mode SIC', 400, 'BOOKING_MODE_MISMATCH');
  if (input.operatingModeRaw === 'Charter/Private' && input.codeMode === 'SIC') throw new LivePilotStoreError('Private hoặc Charter cần chọn code mode PRI hoặc CHA', 400, 'BOOKING_MODE_MISMATCH');
  if (requireRequestId && !/^[0-9a-f-]{36}$/i.test(input.requestId || '')) throw new LivePilotStoreError('Mã yêu cầu tạo hồ sơ không hợp lệ', 400, 'INVALID_REQUEST_ID');
  if (input.handoverStatus === 'HANDED_OVER' && (!input.handoverDate || !input.boatCode.trim() || !input.departureTime)) throw new LivePilotStoreError('Để tự tạo Tour Code cần ngày handover, mã tàu và giờ khởi hành', 400, 'TOUR_CODE_FIELDS_REQUIRED');
  if (!Number.isInteger(input.passengerCount) || input.passengerCount < 0 || input.passengerCount > 999) throw new LivePilotStoreError('Số hành khách phải từ 0 đến 999', 400, 'INVALID_PAX');
  if (input.status === 'CONFIRMED' && (!input.serviceDate || input.passengerCount < 1)) throw new LivePilotStoreError('Booking Confirmed cần ngày đi và ít nhất một hành khách', 400, 'CONFIRMED_FIELDS_REQUIRED');
}

export interface CreatePilotBookingInput {
  requestId: string;
  sourceSystem: PilotSourceSystem;
  sourceBookingRef: string;
  sourceChannel: BookingSourceChannel;
  sourceCategory: PilotCustomerCategory;
  customerCode: string;
  serviceTier: BookingServiceTier;
  codeMode: BookingCodeMode;
  operatingModeRaw: string;
  productCode: PilotProductCode;
  bookingSegment: PilotBookingSegment;
  status: PilotBookingStatus;
  passengerCount: number;
  requestDate: string;
  serviceDate: string;
  departureTime: string;
  handoverStatus: PilotHandoverStatus;
  handoverDate: string;
  tourCode: string;
  boatCode: string;
  boatNote: string;
  excelSyncStatus: PilotExcelSyncStatus;
}

function bookingValues(id: string, version: number, input: Omit<CreatePilotBookingInput, 'requestId'>, codes: { bookingCode: string; sourceChannel: BookingSourceChannel; customerCode: string; serviceTier: BookingServiceTier; codeMode: BookingCodeMode; allocationStatus: PilotBooking['codeAllocationStatus']; boatCode: string; tourCode: string }, createdAt: string, updatedAt: string, dates: { requestDate: string; confirmDate: string }, legacyBoatType = ''): Array<string | number | boolean> {
  return [
    id, version, input.sourceSystem, input.sourceBookingRef.trim(), input.sourceCategory,
    customerType(input.sourceCategory), input.operatingModeRaw, operatingMode(input.operatingModeRaw),
    input.productCode, input.bookingSegment, input.status, input.passengerCount,
    input.serviceDate, input.departureTime, input.handoverStatus, input.handoverDate,
    codes.tourCode, legacyBoatType, input.excelSyncStatus, 'SGRS_STAFF', createdAt, updatedAt,
    codes.bookingCode, codes.sourceChannel, codes.customerCode, codes.serviceTier, codes.codeMode, codes.allocationStatus, codes.boatCode,
    dates.requestDate, dates.confirmDate, input.boatNote.trim(),
  ];
}

function rowData(values: Array<string | number | boolean>) {
  return { values: values.map(sheetCell) };
}

const BOOKING_CODE_SEQUENCE_BASE = 41;

type BookingCodeAllocationInput = Pick<CreatePilotBookingInput, 'sourceChannel' | 'codeMode' | 'serviceTier' | 'customerCode' | 'serviceDate'> & { requestId: string; productCode: string };

function registryRowValues(sequence: number, bookingCode: string, input: BookingCodeAllocationInput, portalBookingId: string, status: string, createdAt: string): Array<string | number | boolean> {
  return [sequence, bookingCode, input.sourceChannel, input.codeMode, input.serviceTier, input.customerCode, input.serviceDate, input.productCode, portalBookingId, status, createdAt];
}

async function appendRegistryReservation(input: BookingCodeAllocationInput, portalBookingId: string, createdAt: string): Promise<number> {
  const spreadsheetId = bookingCodeRegistrySpreadsheetId();
  const accessToken = await getRegistryAccessToken();
  const range = encodeURIComponent("'Booking Code Registry'!A:K");
  const query = new URLSearchParams({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' });
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?${query.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [[0, '', input.sourceChannel, input.codeMode, input.serviceTier, input.customerCode, input.serviceDate, input.productCode, portalBookingId, 'RESERVED', createdAt]] }),
    cache: 'no-store',
  });
  if (!response.ok) throw new LivePilotStoreError(`Booking Code Registry reserve failed with HTTP ${response.status}`, 503, 'BOOKING_CODE_RESERVATION_FAILED');
  const payload = await response.json() as { updates?: { updatedRange?: string } };
  const row = payload.updates?.updatedRange?.match(/!A(\d+):K\d+$/)?.[1];
  const rowNumber = Number(row);
  if (!Number.isInteger(rowNumber) || rowNumber < 3) throw new LivePilotStoreError('Không xác định được dòng cấp số trong Booking Code Registry', 503, 'BOOKING_CODE_REGISTRY_RANGE_INVALID');
  return rowNumber;
}

async function allocateBookingCode(input: BookingCodeAllocationInput, portalBookingId: string, createdAt: string): Promise<{ bookingCode: string; sequence: number }> {
  const registry = await readBookingCodeRegistry();
  checkHeaders(registry.values?.[0], BOOKING_CODE_REGISTRY_HEADERS, 'Booking Code Registry');
  const registryRows = registry.values ?? [];
  const existingIndex = registryRows.findIndex((row, index) => index > 0 && String(row[8] ?? '') === portalBookingId);
  let rowNumber: number;
  let sequence: number;
  if (existingIndex >= 1) {
    const existing = registryRows[existingIndex];
    if (String(existing[2] ?? '') !== input.sourceChannel || String(existing[3] ?? '') !== input.codeMode || String(existing[4] ?? '') !== input.serviceTier || String(existing[5] ?? '') !== input.customerCode || String(existing[6] ?? '') !== input.serviceDate || String(existing[7] ?? '') !== input.productCode) {
      throw new LivePilotStoreError('Yêu cầu tạo mã đã được dùng với bộ thông tin khác. Tải lại form trước khi thử.', 409, 'BOOKING_CODE_REQUEST_CONFLICT');
    }
    rowNumber = existingIndex + 1;
    sequence = Math.max(0, num(existing, 0)) || rowNumber + BOOKING_CODE_SEQUENCE_BASE;
    const existingCode = str(existing, 1);
    if (existingCode) return { bookingCode: existingCode, sequence };
  } else {
    rowNumber = await appendRegistryReservation(input, portalBookingId, createdAt);
    sequence = rowNumber + BOOKING_CODE_SEQUENCE_BASE;
  }
  if (sequence < 44 || sequence > 99_999) throw new LivePilotStoreError('Bộ đếm Booking Code đã vượt ngưỡng hoặc chưa được khởi tạo đúng', 503, 'BOOKING_CODE_SEQUENCE_INVALID');
  const bookingCode = formatBookingCode({ mode: input.codeMode, serviceTier: input.serviceTier, customerCode: input.customerCode, departureDate: input.serviceDate, sequence });
  await sendRegistryBatchUpdate([{ updateCells: { start: { sheetId: bookingCodeRegistrySheetId(), rowIndex: rowNumber - 1, columnIndex: 0 }, rows: [rowData(registryRowValues(sequence, bookingCode, input, portalBookingId, 'ALLOCATED', createdAt))], fields: 'userEnteredValue' } }]);
  return { bookingCode, sequence };
}

/** Allocates a website FIT booking from the same five-digit SGRS registry as the portal. */
export async function allocateWebsiteBookingCode(input: { departureDate: string; requestId: string; productCode: string }): Promise<string> {
  if (!validDate(input.departureDate)) throw new LivePilotStoreError('Ngày khởi hành cho Booking Code không hợp lệ', 400, 'INVALID_DATE');
  if (!/^[0-9a-f-]{36}$/i.test(input.requestId)) throw new LivePilotStoreError('Mã yêu cầu tạo Booking Code không hợp lệ', 400, 'INVALID_REQUEST_ID');
  const productCode = input.productCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(productCode)) throw new LivePilotStoreError('Mã sản phẩm cho Booking Code không hợp lệ', 400, 'INVALID_PRODUCT');
  const allocationInput: BookingCodeAllocationInput = {
    requestId: input.requestId,
    sourceChannel: 'WEB',
    codeMode: 'SIC',
    serviceTier: '',
    customerCode: 'FIT',
    serviceDate: input.departureDate,
    productCode,
  };
  const allocation = await allocateBookingCode(allocationInput, `WEB-${input.requestId}`, new Date().toISOString());
  return allocation.bookingCode;
}

function generatedOpsTourCode(input: Omit<CreatePilotBookingInput, 'requestId'>, bookings: PilotBooking[], existingTourCode = ''): string {
  if (existingTourCode) return existingTourCode;
  if (input.handoverStatus !== 'HANDED_OVER') return input.tourCode.trim();
  if (!input.boatCode.trim() || !input.serviceDate || !input.departureTime) throw new LivePilotStoreError('Thiếu ngày, giờ hoặc mã tàu để tự tạo Tour Code', 400, 'TOUR_CODE_FIELDS_REQUIRED');
  const matchingDeparture = bookings.find(row => row.productCode === input.productCode && row.serviceDate === input.serviceDate && row.boatCode.trim().toUpperCase() === input.boatCode.trim().toUpperCase() && row.departureTime === input.departureTime && row.tourCode);
  if (matchingDeparture?.tourCode) return matchingDeparture.tourCode;
  const baseCode = formatOpsTourCode({ productCode: input.productCode, boatCode: input.boatCode, departureDate: input.serviceDate });
  const baseInUse = bookings.some(row => row.tourCode === baseCode || row.tourCode.startsWith(`${baseCode}.`));
  return formatOpsTourCode({ productCode: input.productCode, boatCode: input.boatCode, departureDate: input.serviceDate, departureTime: input.departureTime, includeTime: baseInUse });
}

export async function createPilotBooking(input: CreatePilotBookingInput, actorAlias = 'SGRS_STAFF', canManageOpsFields = true): Promise<PilotBooking> {
  validateBooking(input);
  if (input.sourceSystem !== 'PORTAL') throw new LivePilotStoreError('Booking mới phải được tạo tại Portal. Kênh khách được chọn riêng.', 400, 'PORTAL_ENTRY_REQUIRED');
  if (!canManageOpsFields && (input.boatCode.trim() || input.boatNote.trim() || input.handoverStatus !== 'PENDING' || input.handoverDate || input.tourCode.trim())) {
    throw new LivePilotStoreError('Phân tàu và handover do Ops PIC cập nhật', 403, 'OPS_FIELDS_RESTRICTED');
  }
  const snapshot = await getLivePilotSnapshot();
  const id = `PILOT-B-${input.requestId}`;
  const existingPilotRecord = snapshot.bookings.find(row => row.id === id);
  if (existingPilotRecord) return existingPilotRecord;
  if (input.sourceBookingRef.trim() && snapshot.bookings.some(row => row.sourceSystem === input.sourceSystem && row.sourceBookingRef.toLowerCase() === input.sourceBookingRef.trim().toLowerCase())) {
    throw new LivePilotStoreError('Mã nguồn này đã có trong ledger pilot. Mở hồ sơ hiện có để cập nhật.', 409, 'DUPLICATE_SOURCE_REF');
  }
  const now = new Date().toISOString();
  const allocation = await allocateBookingCode(input, id, now);
  const tourCode = generatedOpsTourCode(input, snapshot.bookings);
  const localDate = dateInVietnam(now);
  const values = bookingValues(id, 1, input, { bookingCode: allocation.bookingCode, sourceChannel: input.sourceChannel, customerCode: input.customerCode, serviceTier: input.serviceTier, codeMode: input.codeMode, allocationStatus: 'ALLOCATED', boatCode: input.boatCode.trim(), tourCode }, now, now, { requestDate: input.requestDate, confirmDate: input.status === 'CONFIRMED' ? localDate : '' });
  await sendBatchUpdate([
    appendRow({ sheetId: 1904061687, values }),
    appendRow(auditRow('BOOKING', id, 'CREATED', now, JSON.stringify({ sourceSystem: input.sourceSystem, productCode: input.productCode, status: input.status, pax: input.passengerCount, serviceDate: input.serviceDate }), actorAlias)),
  ]);
  return mapBooking(values);
}

export interface UpdatePilotBookingInput extends Omit<CreatePilotBookingInput, 'requestId'> {
  id: string;
  expectedVersion: number;
}

export async function updatePilotBooking(input: UpdatePilotBookingInput, actorAlias = 'SGRS_STAFF', canManageOpsFields = true): Promise<PilotBooking> {
  const ranges = await readPilotRanges();
  checkHeaders(ranges[1]?.values?.[0], BOOKING_HEADERS, 'Pilot Bookings');
  const values = ranges[1]?.values ?? [];
  const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0] ?? '') === input.id);
  if (rowIndex < 1) throw new LivePilotStoreError('Pilot booking không tồn tại', 404, 'PILOT_BOOKING_NOT_FOUND');
  const current = mapBooking(values[rowIndex]);
  validateBooking(input, false, current.boatCode);
  if (!canManageOpsFields && (
    input.boatCode.trim() !== current.boatCode.trim() || input.boatNote.trim() !== current.boatNote.trim() ||
    input.handoverStatus !== current.handoverStatus || input.handoverDate !== current.handoverDate || input.tourCode.trim() !== current.tourCode.trim()
  )) throw new LivePilotStoreError('Phân tàu và handover do Ops PIC cập nhật', 403, 'OPS_FIELDS_RESTRICTED');
  if (current.version !== input.expectedVersion) throw new LivePilotStoreError('Hồ sơ đã được cập nhật ở một phiên khác. Tải lại trước khi lưu.', 409, 'STALE_PILOT_BOOKING');
  if (input.sourceBookingRef.trim() && rowsAfterHeader(ranges[1]).some(row => String(row[0] ?? '') !== input.id && String(row[2] ?? '') === input.sourceSystem && String(row[3] ?? '').toLowerCase() === input.sourceBookingRef.trim().toLowerCase())) {
    throw new LivePilotStoreError('Mã nguồn này đã gắn với một hồ sơ pilot khác', 409, 'DUPLICATE_SOURCE_REF');
  }
  const now = new Date().toISOString();
  const tourCode = generatedOpsTourCode(input, rowsAfterHeader(ranges[1]).map(mapBooking), current.tourCode);
  const confirmDate = input.status === 'CONFIRMED' && current.status !== 'CONFIRMED' ? dateInVietnam(now) : current.confirmDate;
  const nextValues = bookingValues(input.id, current.version + 1, input, { bookingCode: current.bookingCode, sourceChannel: current.sourceChannel, customerCode: current.customerCode, serviceTier: current.serviceTier, codeMode: current.codeMode, allocationStatus: current.codeAllocationStatus, boatCode: input.boatCode.trim(), tourCode }, current.createdAt, now, { requestDate: input.requestDate, confirmDate }, current.boatType);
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
  boatNote: string;
  capacityLimit: number;
  hasConfirmedSeries: boolean;
  seriesBookingCode: string;
  seriesBoatCode: string;
  seriesBoatNote: string;
  allocationStatus: PilotAllocationStatus;
  sourceTourCode: string;
  excelSyncStatus: PilotExcelSyncStatus;
}

function departureValues(id: string, input: PilotDepartureInput, createdAt: string, updatedAt: string): Array<string | number | boolean> {
  const mealOption = input.productCode === 'CCHL' ? 'WITH_LUNCH' : input.productCode === 'CCHO' ? 'NO_LUNCH' : '';
  return [id, input.productCode, input.serviceDate, input.departureTime, mealOption, input.allocationMode, input.boatCode.trim(), input.capacityLimit, input.hasConfirmedSeries, input.seriesBookingCode.trim(), input.seriesBoatCode.trim(), input.allocationStatus, input.sourceTourCode.trim(), input.excelSyncStatus, 'SGRS_STAFF', createdAt, updatedAt, input.boatNote.trim(), input.seriesBoatNote.trim()];
}

function validateDeparture(input: PilotDepartureInput, legacyBoatCodes: string[] = []): void {
  if (!validDate(input.serviceDate)) throw new LivePilotStoreError('Ngày khởi hành không hợp lệ', 400, 'INVALID_DATE');
  if (!input.departureTime || !/^\d{2}:\d{2}$/.test(input.departureTime)) throw new LivePilotStoreError('Giờ khởi hành không hợp lệ', 400, 'INVALID_TIME');
  if (!validBoatCode(input.boatCode, legacyBoatCodes[0]) || !validBoatCode(input.seriesBoatCode, legacyBoatCodes[1])) throw new LivePilotStoreError('Chọn SGRS01, SGRS02 hoặc Other trong danh sách mã tàu', 400, 'INVALID_BOAT_CODE');
  if (input.boatNote.length > 120 || input.seriesBoatNote.length > 120) throw new LivePilotStoreError('Ghi chú tàu tối đa 120 ký tự', 400, 'INVALID_BOAT_NOTE');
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
  expectedUpdatedAt: string;
}

export async function updatePilotDeparture(input: UpdatePilotDepartureInput, actorAlias = 'SGRS_STAFF'): Promise<PilotDeparture> {
  const ranges = await readPilotRanges();
  checkHeaders(ranges[0]?.values?.[0], DEPARTURE_HEADERS, 'Pilot Departures');
  const values = ranges[0]?.values ?? [];
  const rowIndex = values.findIndex((row, index) => index > 0 && String(row[0] ?? '') === input.id);
  if (rowIndex < 1) throw new LivePilotStoreError('Pilot departure không tồn tại', 404, 'PILOT_DEPARTURE_NOT_FOUND');
  const current = mapDeparture(values[rowIndex]);
  validateDeparture(input, [current.boatCode, current.seriesBoatCode]);
  if (!input.expectedUpdatedAt || current.updatedAt !== input.expectedUpdatedAt) {
    throw new LivePilotStoreError('Allocation đã được cập nhật ở phiên khác. Tải lại dữ liệu rồi thử lại.', 409, 'STALE_PILOT_DEPARTURE');
  }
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
