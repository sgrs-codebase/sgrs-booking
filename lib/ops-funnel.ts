import 'server-only';

import {
  OPS_APPROVED_SOURCE_RANGES,
  readOpsSheetProjection,
} from '@/lib/ops-google-reader';
import { readOpsWebsiteProjection } from '@/lib/ops-airtable-reader';
import {
  normalizeBookingMode,
  normalizeBookingSegment,
  normalizeBookingStatus,
  normalizeCustomerType,
  normalizeSalesTrackerBooking,
  type OpsBookingStatus,
  type OpsCustomerType,
} from '@/lib/ops-inventory';
import { CCHL_TOUR_ID, CCHO_TOUR_ID } from '@/lib/cchd-no-lunch-gate';
import { buildCchdSeriesGateSummary } from '@/lib/cchd-series-gate';
import { NIGHT_TOUR_ID } from '@/lib/night-tour';
import { isCanonicalBookingCode } from '@/lib/booking-code';

type SourceKey = 'sales' | 'operations' | 'website';
type SourceStatus = 'connected' | 'not-configured' | 'error';

export interface OpsFunnelSource {
  key: SourceKey;
  label: string;
  status: SourceStatus;
  rowCount?: number;
  syncedAt?: string;
  detail?: string;
}

export type OpsFunnelLinkState =
  | 'REQUEST_ONLY'
  | 'SALES_AUTHORITY'
  | 'MATCHED_TO_OPS'
  | 'HANDOVER_MISSING_OPS'
  | 'OPS_BEFORE_HANDOVER'
  | 'OPS_ONLY'
  | 'WEB_ORDER_UNCROSSREFERENCED'
  | 'WEB_BOOKING_CODED'
  | 'RELEASED';

export interface OpsFunnelBooking {
  id: string;
  source: 'SALES' | 'OPS' | 'WEBSITE';
  bookingCode: string | null;
  orderId: string | null;
  tourCode: string | null;
  productCode: string | null;
  customerCategory: string | null;
  customerType: OpsCustomerType | null;
  bookingMode: string | null;
  bookingSegment: string | null;
  status: string;
  departureDate: string | null;
  departureDateRaw: string;
  passengerCount: number | null;
  passengerCountRaw: string;
  boatType: string | null;
  linkage: OpsFunnelLinkState;
  issues: string[];
}

export interface OpsFunnelWebsiteDate {
  tourId: string;
  productCode: string | null;
  date: string;
  time: string;
  capacity: number;
  activeOrderCount: number;
  occupiedSeats: number;
  remainingSeats: number;
  confirmedSalesBookings: number;
  confirmedSalesPax: number;
  salesOpsMatchedBookings: number;
  seriesConfirmed: boolean;
  releaseReview: string;
}

export interface OpsFunnelSnapshot {
  sources: OpsFunnelSource[];
  bookings: OpsFunnelBooking[];
  websiteDates: OpsFunnelWebsiteDate[];
  seriesMarkerConfigured: boolean;
  seriesEligibleDates: string[];
  summary: {
    salesRows: number;
    salesRequests: number;
    salesConfirmed: number;
    matchedToOps: number;
    handoverNeedsReview: number;
    operationsRows: number;
    operationsOnly: number;
    websiteOrders: number;
    websiteDates: number;
  };
  checkedAt: string;
  automaticAvailabilityEnabled: false;
}

interface SalesRecord {
  bookingCode: string;
  productCode: string;
  status: OpsBookingStatus | null;
  statusRaw: string;
  category: string;
  customerType: OpsCustomerType;
  bookingModeRaw: string;
  bookingMode: string;
  segmentRaw: string;
  segment: string;
  date: string | null;
  dateRaw: string;
  pax: number | null;
  paxRaw: string;
  handover: 'PENDING' | 'HANDED_OVER' | 'UNCLASSIFIED';
  issues: string[];
}

interface OperationsRecord {
  bookingCode: string;
  tourCode: string;
  date: string | null;
  dateRaw: string;
  route: string;
  totalPax: number | null;
  boatType: string;
  passengerRows: number | null;
  issues: string[];
}

interface ParsedTable {
  headers: string[];
  rows: unknown[][];
  indexes: Record<string, number>;
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function normalizedHeader(value: unknown): string {
  return text(value).toLowerCase().replace(/[\s_-]+/g, ' ');
}

function parseTable(values: unknown[][] | undefined, required: string[]): ParsedTable | null {
  if (!values?.length) return null;
  const headers = values[0].map(normalizedHeader);
  const indexes = Object.fromEntries(required.map(name => [name, headers.indexOf(name)]));
  if (Object.values(indexes).some(index => index < 0)) return null;
  return { headers, rows: values.slice(1), indexes };
}

function dateKey(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
  }
  const raw = text(value);
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!iso && !dmy) return null;
  const year = Number(iso ? iso[1] : dmy![3]);
  const month = Number(iso ? iso[2] : dmy![2]);
  const day = Number(iso ? iso[3] : dmy![1]);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function nonNegativeInteger(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null;
  const raw = text(value).replace(/,/g, '');
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function isPopulated(row: unknown[]): boolean {
  return row.some(value => text(value) !== '');
}

function parseSales(values: unknown[][] | undefined): { records: SalesRecord[]; valid: boolean; seriesMarkerConfigured: boolean } {
  const table = parseTable(values, [
    'booking code', 'sales status', 'customer category', 'product code', 'booking mode',
    'pax', 'departure date', 'ope handover', 'handover date', 'booking segment',
  ]);
  if (!table) return { records: [], valid: false, seriesMarkerConfigured: false };

  const records = table.rows.filter(isPopulated).map(row => {
    const get = (name: string) => row[table.indexes[name]];
    const bookingCode = text(get('booking code'));
    const statusRaw = text(get('sales status'));
    const category = text(get('customer category'));
    const productCode = text(get('product code')).toUpperCase();
    const bookingModeRaw = text(get('booking mode'));
    const paxRaw = text(get('pax'));
    const dateRaw = text(get('departure date'));
    const segmentRaw = text(get('booking segment'));
    const status = normalizeBookingStatus(statusRaw);
    const normalized = normalizeSalesTrackerBooking({
      bookingCode,
      status: statusRaw,
      customerCategory: category,
      productCode,
      tourInformationType: bookingModeRaw,
      quantity: paxRaw,
      departureDate: dateRaw,
      opeHandover: get('ope handover'),
      bookingSegment: segmentRaw,
    });

    // Month-only requests such as 08/2027 are meaningful Sales requests. They
    // stay visible as raw text and are not treated as a valid departure date.
    const issues = normalized.issues.filter(issue => {
      if (issue === 'Invalid departure date' && status !== 'CONFIRMED') return false;
      if (issue === 'Invalid passenger quantity' && status !== 'CONFIRMED') return false;
      return true;
    });

    return {
      bookingCode,
      productCode,
      status,
      statusRaw,
      category,
      customerType: normalizeCustomerType(category),
      bookingModeRaw,
      bookingMode: normalizeBookingMode(bookingModeRaw),
      segmentRaw,
      segment: normalizeBookingSegment(segmentRaw),
      date: dateKey(get('departure date')),
      dateRaw,
      pax: nonNegativeInteger(get('pax')),
      paxRaw,
      handover: normalized.handoverState,
      issues,
    } satisfies SalesRecord;
  });
  return { records, valid: true, seriesMarkerConfigured: table.headers.includes('booking segment') };
}

function parseOperations(
  passengerValues: unknown[][] | undefined,
  departureValues: unknown[][] | undefined,
): { records: OperationsRecord[]; valid: boolean; passengerValid: boolean } {
  const passengerTable = parseTable(passengerValues, [
    'booking code', 'pax type', 'customer category', 'platform', 'route',
    'departure date', 'tour code', 'boat type', 'operation status',
  ]);
  const departureTable = parseTable(departureValues, [
    'tour code', 'booking code', 'departure date', 'route', 'total pax', 'boat type',
  ]);
  if (!departureTable) return { records: [], valid: false, passengerValid: Boolean(passengerTable) };

  const passengerCounts = new Map<string, number>();
  if (passengerTable) {
    for (const row of passengerTable.rows.filter(isPopulated)) {
      const bookingCode = text(row[passengerTable.indexes['booking code']]);
      const tourCode = text(row[passengerTable.indexes['tour code']]);
      const date = dateKey(row[passengerTable.indexes['departure date']]);
      if (!bookingCode || !tourCode || !date) continue;
      const key = `${bookingCode}|${tourCode}|${date}`;
      passengerCounts.set(key, (passengerCounts.get(key) ?? 0) + 1);
    }
  }

  const records = departureTable.rows.filter(isPopulated).map(row => {
    const bookingCode = text(row[departureTable.indexes['booking code']]);
    const tourCode = text(row[departureTable.indexes['tour code']]);
    const dateRaw = text(row[departureTable.indexes['departure date']]);
    const date = dateKey(dateRaw);
    const totalPax = nonNegativeInteger(row[departureTable.indexes['total pax']]);
    const passengerRows = date && bookingCode && tourCode
      ? passengerCounts.get(`${bookingCode}|${tourCode}|${date}`) ?? null
      : null;
    const issues: string[] = [];
    if (!bookingCode) issues.push('Thiếu Booking Code ở Ops');
    if (!tourCode) issues.push('Thiếu Tour Code ở Ops');
    if (!date) issues.push('Ngày Ops không hợp lệ');
    if (totalPax === null) issues.push('Total Pax ở Ops không hợp lệ');
    if (passengerTable && passengerRows !== null && totalPax !== null && passengerRows !== totalPax) {
      issues.push('Passenger List lệch Total Pax');
    }
    return {
      bookingCode,
      tourCode,
      date,
      dateRaw,
      route: text(row[departureTable.indexes.route]),
      totalPax,
      boatType: text(row[departureTable.indexes['boat type']]),
      passengerRows,
      issues,
    } satisfies OperationsRecord;
  });
  return { records, valid: Boolean(passengerTable), passengerValid: Boolean(passengerTable) };
}

function salesOpsKey(bookingCode: string, date: string | null): string {
  return `${bookingCode.trim()}|${date ?? ''}`;
}

function salesLinkState(record: SalesRecord): OpsFunnelLinkState {
  if (record.status === 'CANCELLED' || record.status === 'DONE') return 'RELEASED';
  if (record.status === 'NEW_REQUEST' || record.status === 'PENDING' || record.status === null) return 'REQUEST_ONLY';
  return record.handover === 'HANDED_OVER' ? 'HANDOVER_MISSING_OPS' : 'SALES_AUTHORITY';
}

function mapSalesRecord(record: SalesRecord, ops: OperationsRecord | undefined): OpsFunnelBooking {
  let linkage = salesLinkState(record);
  const issues = [...record.issues];
  let pax = record.pax;
  let tourCode: string | null = null;
  let boatType: string | null = null;

  if (record.handover === 'HANDED_OVER' && record.status === 'CONFIRMED') {
    if (ops) {
      linkage = 'MATCHED_TO_OPS';
      tourCode = ops.tourCode || null;
      boatType = ops.boatType || null;
      pax = ops.totalPax;
      issues.push(...ops.issues);
      if (record.pax !== null && ops.totalPax !== null && record.pax !== ops.totalPax) {
        issues.push('Pax Sales khác Total Pax Ops');
      }
    } else {
      linkage = 'HANDOVER_MISSING_OPS';
      issues.push('Đã bàn giao nhưng chưa khớp Booking Code + ngày trong Ops');
    }
  } else if (ops && record.status !== 'CANCELLED' && record.status !== 'DONE') {
    linkage = 'OPS_BEFORE_HANDOVER';
    tourCode = ops.tourCode || null;
    boatType = ops.boatType || null;
    issues.push('Có bản ghi Ops nhưng Sales chưa ghi nhận bàn giao hoàn tất');
  }

  if (!record.bookingCode) issues.push('Thiếu Booking Code');
  return {
    id: `SALES:${record.bookingCode || 'missing'}:${record.date || record.dateRaw}`,
    source: 'SALES',
    bookingCode: record.bookingCode || null,
    orderId: null,
    tourCode,
    productCode: record.productCode || null,
    customerCategory: record.category || null,
    customerType: record.customerType,
    bookingMode: record.bookingModeRaw || record.bookingMode,
    bookingSegment: record.segmentRaw || null,
    status: record.statusRaw || 'Chưa phân loại',
    departureDate: record.date,
    departureDateRaw: record.dateRaw,
    passengerCount: pax,
    passengerCountRaw: record.paxRaw,
    boatType,
    linkage,
    issues: [...new Set(issues)],
  };
}

function mappedTourIdToProductCode(tourId: string): string | null {
  if (tourId === CCHL_TOUR_ID) return 'CCHL';
  if (tourId === CCHO_TOUR_ID) return 'CCHO';
  if (tourId === NIGHT_TOUR_ID) return 'SGRN';
  return null;
}

function mappedProductToTourId(productCode: string): string | null {
  if (productCode === 'CCHL') return CCHL_TOUR_ID;
  if (productCode === 'CCHO') return CCHO_TOUR_ID;
  if (productCode === 'SGRN') return NIGHT_TOUR_ID;
  return null;
}

function sourceHealth(
  key: SourceKey,
  label: string,
  status: SourceStatus,
  rowCount?: number,
  syncedAt?: string,
  detail?: string,
): OpsFunnelSource {
  return { key, label, status, rowCount, syncedAt, detail };
}

function countRows(values: unknown[][] | undefined): number {
  return values?.slice(1).filter(isPopulated).length ?? 0;
}

function sourceResult<T>(
  key: SourceKey,
  label: string,
  configured: boolean,
  result: PromiseSettledResult<T>,
  rowCount?: number,
  syncedAt?: string,
  valid = true,
): OpsFunnelSource {
  if (!configured) {
    return sourceHealth(key, label, 'not-configured', undefined, undefined, 'Cần cấu hình quyền đọc trong môi trường Preview.');
  }
  if (result.status === 'rejected') {
    return sourceHealth(key, label, 'error', undefined, undefined, 'Không đọc được nguồn bằng quyền hiện tại.');
  }
  if (!valid) {
    return sourceHealth(key, label, 'error', rowCount, syncedAt, 'Cấu trúc cột nguồn chưa khớp mapping đã duyệt.');
  }
  return sourceHealth(key, label, 'connected', rowCount, syncedAt);
}

export async function getOpsFunnelSnapshot(): Promise<OpsFunnelSnapshot> {
  const salesId = process.env.OPS_SALES_SHEET_ID?.trim();
  const operationsId = process.env.OPS_OPERATIONS_SHEET_ID?.trim();
  const sheetsConfigured = Boolean(
    process.env.OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
    process.env.OPS_GCP_WIF_AUDIENCE?.trim(),
  );
  const salesConfigured = Boolean(salesId && sheetsConfigured);
  const operationsConfigured = Boolean(operationsId && sheetsConfigured);
  const websiteConfigured = Boolean(
    process.env.OPS_AIRTABLE_READ_TOKEN?.trim() && process.env.OPS_AIRTABLE_BASE_ID?.trim(),
  );

  const salesPromise = salesConfigured
    ? readOpsSheetProjection(salesId ?? '', OPS_APPROVED_SOURCE_RANGES.sales)
    : Promise.reject(new Error('Sales mirror is not configured'));
  const operationsPromise = operationsConfigured
    ? readOpsSheetProjection(operationsId ?? '', [
      ...OPS_APPROVED_SOURCE_RANGES.operationsPassengerList,
      ...OPS_APPROVED_SOURCE_RANGES.operationsDepartureControl,
    ])
    : Promise.reject(new Error('Operations mirror is not configured'));
  const websitePromise = websiteConfigured
    ? readOpsWebsiteProjection()
    : Promise.reject(new Error('Website source is not configured'));

  const [salesResult, operationsResult, websiteResult] = await Promise.allSettled([
    salesPromise,
    operationsPromise,
    websitePromise,
  ]);

  const salesValues = salesResult.status === 'fulfilled'
    ? salesResult.value.values[0]?.values ?? []
    : [];
  const operationsPassengerValues = operationsResult.status === 'fulfilled'
    ? operationsResult.value.values[0]?.values ?? []
    : [];
  const operationsDepartureValues = operationsResult.status === 'fulfilled'
    ? operationsResult.value.values[1]?.values ?? []
    : [];

  const salesParsed = parseSales(salesValues);
  const operationsParsed = parseOperations(operationsPassengerValues, operationsDepartureValues);
  const seriesGate = buildCchdSeriesGateSummary(
    salesValues,
    operationsDepartureValues,
    new Date(),
  );

  const opsBySalesKey = new Map<string, OperationsRecord[]>();
  for (const ops of operationsParsed.records) {
    if (!ops.bookingCode) continue;
    const key = salesOpsKey(ops.bookingCode, ops.date);
    const rows = opsBySalesKey.get(key) ?? [];
    rows.push(ops);
    opsBySalesKey.set(key, rows);
  }

  const usedOps = new Set<OperationsRecord>();
  const bookings: OpsFunnelBooking[] = [];
  for (const sales of salesParsed.records) {
    const matchingOps = opsBySalesKey.get(salesOpsKey(sales.bookingCode, sales.date)) ?? [];
    const exactOps = matchingOps.length === 1 ? matchingOps[0] : undefined;
    if (exactOps) usedOps.add(exactOps);
    const mapped = mapSalesRecord(sales, exactOps);
    if (matchingOps.length > 1) {
      mapped.linkage = 'HANDOVER_MISSING_OPS';
      mapped.issues = [...new Set([...mapped.issues, 'Một Booking Code/ngày khớp nhiều dòng Ops, cần đối chiếu thủ công'])];
    }
    bookings.push(mapped);
  }

  for (const ops of operationsParsed.records) {
    if (usedOps.has(ops)) continue;
    const matchedSales = salesParsed.records.some(sales =>
      sales.bookingCode === ops.bookingCode && sales.date === ops.date,
    );
    if (matchedSales) continue;
    bookings.push({
      id: `OPS:${ops.tourCode}:${ops.bookingCode}:${ops.date ?? ops.dateRaw}`,
      source: 'OPS',
      bookingCode: ops.bookingCode || null,
      orderId: null,
      tourCode: ops.tourCode || null,
      productCode: null,
      customerCategory: null,
      customerType: null,
      bookingMode: null,
      bookingSegment: null,
      status: 'Ops record',
      departureDate: ops.date,
      departureDateRaw: ops.dateRaw,
      passengerCount: ops.totalPax,
      passengerCountRaw: ops.totalPax === null ? '' : String(ops.totalPax),
      boatType: ops.boatType || null,
      linkage: 'OPS_ONLY',
      issues: [...new Set(['Không tìm thấy Booking Code + ngày tương ứng trong Sales', ...ops.issues])],
    });
  }

  const websiteOrders = websiteResult.status === 'fulfilled' ? websiteResult.value.orders : [];
  for (const order of websiteOrders) {
    const hasSharedBookingCode = isCanonicalBookingCode(order.orderId);
    bookings.push({
      id: `WEB:${order.orderId}`,
      source: 'WEBSITE',
      bookingCode: hasSharedBookingCode ? order.orderId : null,
      orderId: order.orderId,
      tourCode: null,
      productCode: mappedTourIdToProductCode(order.tourId),
      customerCategory: 'Khách lẻ',
      customerType: 'B2C',
      bookingMode: null,
      bookingSegment: null,
      status: order.bookingStatus || 'Chưa phân loại',
      departureDate: dateKey(order.travelDate),
      departureDateRaw: order.travelDate,
      passengerCount: order.seatCount,
      passengerCountRaw: String(order.seatCount),
      boatType: null,
      linkage: hasSharedBookingCode ? 'WEB_BOOKING_CODED' : 'WEB_ORDER_UNCROSSREFERENCED',
      issues: hasSharedBookingCode ? [] : ['Website Order ID cũ chưa được quy đổi sang Booking Code dùng chung'],
    });
  }

  const confirmedSalesByProductDate = new Map<string, { bookings: number; pax: number; matched: number }>();
  for (const record of bookings) {
    if (record.source !== 'SALES' || normalizeBookingStatus(record.status) !== 'CONFIRMED' || !record.departureDate) continue;
    const tourId = mappedProductToTourId(record.productCode || '');
    if (!tourId) continue;
    const key = `${tourId}|${record.departureDate}`;
    const current = confirmedSalesByProductDate.get(key) ?? { bookings: 0, pax: 0, matched: 0 };
    current.bookings += 1;
    current.pax += record.passengerCount ?? 0;
    if (record.linkage === 'MATCHED_TO_OPS') current.matched += 1;
    confirmedSalesByProductDate.set(key, current);
  }

  const activeOrdersByTourDate = new Map<string, { count: number; seats: number }>();
  for (const order of websiteOrders) {
    const date = dateKey(order.travelDate);
    if (!date) continue;
    const key = `${order.tourId}|${date}|${order.departureTime}`;
    const current = activeOrdersByTourDate.get(key) ?? { count: 0, seats: 0 };
    current.count += 1;
    current.seats += order.seatCount;
    activeOrdersByTourDate.set(key, current);
  }

  const websiteDates: OpsFunnelWebsiteDate[] = websiteResult.status === 'fulfilled'
    ? websiteResult.value.tourDates.map(date => {
      const key = `${date.tourId}|${date.date}|${date.departureTime}`;
      const occupied = activeOrdersByTourDate.get(key) ?? { count: 0, seats: 0 };
      const productCode = mappedTourIdToProductCode(date.tourId);
      const salesAggregate = confirmedSalesByProductDate.get(`${date.tourId}|${date.date}`) ?? { bookings: 0, pax: 0, matched: 0 };
      const seriesConfirmed = productCode === 'CCHO' && seriesGate.eligibleDates.includes(date.date);
      let releaseReview = 'Chưa có mapping sản phẩm Sales cho tourId này';
      if (productCode === 'CCHL') {
        releaseReview = 'Ngày web đã có. Cần tiếp tục đối chiếu phân bổ canoe retail trong Ops.';
      } else if (productCode === 'CCHO') {
        releaseReview = seriesConfirmed
          ? 'Có Series Confirmed. Cần xác nhận canoe riêng cho nhóm khách lẻ.'
          : 'No Lunch giữ đóng vì chưa có Series Confirmed hợp lệ.';
      }
      return {
        tourId: date.tourId,
        productCode,
        date: date.date,
        time: date.departureTime,
        capacity: date.configuredCapacity,
        activeOrderCount: occupied.count,
        occupiedSeats: occupied.seats,
        remainingSeats: Math.max(0, date.configuredCapacity - occupied.seats),
        confirmedSalesBookings: salesAggregate.bookings,
        confirmedSalesPax: salesAggregate.pax,
        salesOpsMatchedBookings: salesAggregate.matched,
        seriesConfirmed,
        releaseReview,
      };
    })
    : [];

  const salesSource = sourceResult(
    'sales', 'Sales tracker mirror', salesConfigured, salesResult,
    countRows(salesValues), salesResult.status === 'fulfilled' ? salesResult.value.syncedAt : undefined,
    salesParsed.valid,
  );
  const operationsSource = sourceResult(
    'operations', 'Operations booking mirror', operationsConfigured, operationsResult,
    countRows(operationsPassengerValues) + countRows(operationsDepartureValues),
    operationsResult.status === 'fulfilled' ? operationsResult.value.syncedAt : undefined,
    operationsParsed.valid,
  );
  const websiteSource = sourceResult(
    'website', 'Website booking · Airtable', websiteConfigured, websiteResult,
    websiteResult.status === 'fulfilled' ? websiteOrders.length + websiteResult.value.tourDates.length : undefined,
    websiteResult.status === 'fulfilled' ? websiteResult.value.syncedAt : undefined,
  );
  if (operationsSource.status === 'connected' && !operationsParsed.passengerValid) {
    operationsSource.detail = 'Departure control đọc được nhưng cấu trúc Ops Passenger chưa khớp mapping.';
  }
  const sources: OpsFunnelSource[] = [salesSource, operationsSource, websiteSource];

  const salesRequests = salesParsed.records.filter(row => row.status === 'NEW_REQUEST' || row.status === 'PENDING').length;
  const salesConfirmed = salesParsed.records.filter(row => row.status === 'CONFIRMED').length;
  const matchedToOps = bookings.filter(row => row.source === 'SALES' && row.linkage === 'MATCHED_TO_OPS').length;
  const handoverNeedsReview = bookings.filter(row => row.linkage === 'HANDOVER_MISSING_OPS' || row.linkage === 'OPS_BEFORE_HANDOVER').length;
  const operationsOnly = bookings.filter(row => row.linkage === 'OPS_ONLY').length;

  return {
    sources,
    bookings: bookings.sort((a, b) => (a.departureDate ?? a.departureDateRaw).localeCompare(b.departureDate ?? b.departureDateRaw)),
    websiteDates: websiteDates.sort((a, b) => `${a.date}|${a.time}`.localeCompare(`${b.date}|${b.time}`)),
    seriesMarkerConfigured: salesParsed.seriesMarkerConfigured,
    seriesEligibleDates: seriesGate.eligibleDates,
    summary: {
      salesRows: salesParsed.records.length,
      salesRequests,
      salesConfirmed,
      matchedToOps,
      handoverNeedsReview,
      operationsRows: operationsParsed.records.length,
      operationsOnly,
      websiteOrders: websiteOrders.length,
      websiteDates: websiteDates.length,
    },
    checkedAt: new Date().toISOString(),
    automaticAvailabilityEnabled: false,
  };
}
