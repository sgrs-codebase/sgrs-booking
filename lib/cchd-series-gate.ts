/**
 * Read-only Series gate for the public Củ Chi Half Day No Lunch product.
 *
 * A date qualifies only when Sales has an explicit Series segment and a
 * confirmed Củ Chi booking with a valid future departure date. Once OPE has
 * taken handover, the same booking code/date must also exist in Ops Departure.
 * Missing or changed source fields fail closed.
 */

export type CchdSeriesGateStatus = 'connected' | 'invalid-headers';

export interface CchdSeriesGateSummary {
  status: CchdSeriesGateStatus;
  seriesMarkerConfigured: boolean;
  confirmedSeriesBookings: number;
  eligibleDates: string[];
  reason: string;
}

const CU_CHI_PRODUCT_CODES = new Set(['CCBD', 'CCHD', 'CCHL', 'CCHO']);

function normalizeHeader(value: unknown): string {
  return typeof value === 'string'
    ? value.trim().toLowerCase().replace(/[\s_-]+/g, ' ')
    : '';
}

function headerIndexes(values: unknown[] | undefined, expected: string[]): number[] | null {
  if (!values) return null;
  const headers = values.map(normalizeHeader);
  const indexes = expected.map(label => headers.indexOf(label));
  return indexes.every(index => index >= 0) ? indexes : null;
}

function parseDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
  let year = 0;
  let month = 0;
  let day = 0;
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    const sourceYear = Number(dmy[3]);
    year = dmy[3].length === 2 ? 2000 + sourceYear : sourceYear;
  } else {
    return null;
  }
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeHandover(value: unknown): 'PENDING' | 'HANDED_OVER' | 'UNCLASSIFIED' {
  if (typeof value !== 'string' || !value.trim()) return 'PENDING';
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (normalized === 'pending') return 'PENDING';
  if (['handed over', 'complete', 'completed'].includes(normalized)) return 'HANDED_OVER';
  return 'UNCLASSIFIED';
}

function hasOpsHandoverMatch(
  bookingCode: string,
  date: string,
  opsRows: unknown[][],
  opsIndexes: number[],
): boolean {
  const [codeIndex, dateIndex] = opsIndexes;
  return opsRows.slice(1).some(row =>
    String(row[codeIndex] ?? '').trim() === bookingCode &&
    parseDate(String(row[dateIndex] ?? '')) === date,
  );
}

function parsePaxWithinBoatLimit(value: unknown): boolean {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 && value <= 30;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const exact = trimmed.match(/^\d+$/);
  if (exact) {
    const pax = Number(exact[0]);
    return pax > 0 && pax <= 30;
  }
  // A range is accepted only when its full upper bound fits one 30-seat boat.
  const range = trimmed.match(/^(\d+)\s*[-–]\s*(\d+)$/);
  if (!range) return false;
  const lower = Number(range[1]);
  const upper = Number(range[2]);
  return lower > 0 && upper >= lower && upper <= 30;
}

export function buildCchdSeriesGateSummary(
  salesValues: unknown[][],
  opsDepartureValues: unknown[][],
  now = new Date(),
): CchdSeriesGateSummary {
  const salesIndexes = headerIndexes(salesValues[0], [
    'booking code', 'sales status', 'product code', 'pax', 'departure date',
    'ope handover', 'booking segment',
  ]);
  const opsIndexes = headerIndexes(opsDepartureValues[0], [
    'booking code', 'departure date',
  ]);
  if (!salesIndexes || !opsIndexes) {
    return {
      status: 'invalid-headers',
      seriesMarkerConfigured: false,
      confirmedSeriesBookings: 0,
      eligibleDates: [],
      reason: 'Cấu trúc Sales/Ops đã thay đổi. Hệ thống giữ No Lunch đóng cho tới khi rà soát mapping.',
    };
  }

  const [codeIndex, statusIndex, productIndex, paxIndex, dateIndex, handoverIndex, segmentIndex] = salesIndexes;
  // Departure dates are operated in Vietnam. Use the local calendar day so
  // rows cannot remain eligible for yesterday during the UTC/Vietnam rollover.
  const todayParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const todayValues = Object.fromEntries(todayParts.map(part => [part.type, part.value]));
  const today = `${todayValues.year}-${todayValues.month}-${todayValues.day}`;
  const eligible = new Map<string, Set<string>>();

  for (const row of salesValues.slice(1)) {
    if (!row.some(cell => String(cell ?? '').trim() !== '')) continue;
    const status = String(row[statusIndex] ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    const segment = String(row[segmentIndex] ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
    const productCode = String(row[productIndex] ?? '').trim().toUpperCase();
    const bookingCode = String(row[codeIndex] ?? '').trim();
    const departureDate = parseDate(row[dateIndex]);
    if (
      status !== 'confirmed' ||
      segment !== 'series' ||
      !CU_CHI_PRODUCT_CODES.has(productCode) ||
      !bookingCode ||
      !departureDate ||
      departureDate < today ||
      !parsePaxWithinBoatLimit(row[paxIndex])
    ) continue;

    const handover = normalizeHandover(row[handoverIndex]);
    if (handover === 'UNCLASSIFIED') continue;
    if (
      handover === 'HANDED_OVER' &&
      !hasOpsHandoverMatch(bookingCode, departureDate, opsDepartureValues, opsIndexes)
    ) continue;

    const codes = eligible.get(departureDate) ?? new Set<string>();
    codes.add(bookingCode);
    eligible.set(departureDate, codes);
  }

  const eligibleDates = [...eligible.keys()].sort();
  const confirmedSeriesBookings = [...eligible.values()].reduce((count, codes) => count + codes.size, 0);
  return {
    status: 'connected',
    seriesMarkerConfigured: true,
    confirmedSeriesBookings,
    eligibleDates,
    reason: eligibleDates.length > 0
      ? 'No Lunch chỉ được phép ở các ngày có Series đã Confirmed, với dữ liệu đối soát theo Booking Code sau OPE handover.'
      : 'Chưa có Series Củ Chi đã Confirmed và đủ điều kiện trong Sales. No Lunch vẫn đóng.',
  };
}
