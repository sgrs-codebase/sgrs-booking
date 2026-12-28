import { buildCchdSeriesGateSummary, type CchdSeriesGateSummary } from './cchd-series-gate.ts';

export interface CchdPreviewSummary {
  productId: 'cu-chi-binh-duong-half-wl';
  productCode: 'CCHL';
  productLabel: 'Củ Chi Tunnels Half Day · With Lunch';
  sourceStatus: 'connected' | 'invalid-headers';
  syncedAt: string;
  matchingSalesRows: number;
  confirmedRowsWithValidDates: number;
  newRequestRows: number;
  operationsDepartureRows: number;
  publicDates: string[];
  noLunchSeriesGate: CchdSeriesGateSummary;
  bookingEnabled: false;
  paymentsEnabled: false;
  reason: string;
}

type CchlSalesRow = { bookingCode: string; status: string; departureDate: string | null };
const PRODUCT_ID = 'cu-chi-binh-duong-half-wl' as const;
const PRODUCT_LABEL = 'Củ Chi Tunnels Half Day · With Lunch' as const;

function normalizeHeader(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_-]+/g, ' ') : '';
}

function headerIndexes(row: unknown[] | undefined, expected: string[]): number[] | null {
  if (!row) return null;
  const headers = row.map(normalizeHeader);
  const indexes = expected.map(name => headers.indexOf(name));
  return indexes.every(index => index >= 0) ? indexes : null;
}

function parseDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!iso && !dmy) return null;
  const year = Number(iso ? iso[1] : dmy![3]);
  const month = Number(iso ? iso[2] : dmy![2]);
  const day = Number(iso ? iso[3] : dmy![1]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function salesRows(values: unknown[][]): CchlSalesRow[] | null {
  const indexes = headerIndexes(values[0], [
    'booking code', 'sales status', 'customer category', 'product code', 'booking mode',
    'pax', 'departure date', 'ope handover', 'handover date', 'booking segment',
  ]);
  if (!indexes) return null;
  const [codeIndex, statusIndex, , productIndex, , , dateIndex] = indexes;
  return values.slice(1)
    .filter(row => row.some(cell => String(cell ?? '').trim() !== ''))
    .filter(row => String(row[productIndex] ?? '').trim().toUpperCase() === 'CCHL')
    .map(row => ({
      bookingCode: String(row[codeIndex] ?? '').trim(),
      status: String(row[statusIndex] ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' '),
      departureDate: parseDate(row[dateIndex]),
    }));
}

function hasOpsHeaders(values: unknown[][]): boolean {
  return headerIndexes(values[0], ['tour code', 'booking code', 'departure date', 'route', 'total pax', 'boat type']) !== null;
}

export function buildCchdPreviewSummary(
  salesValues: unknown[][],
  opsDepartureValues: unknown[][],
  syncedAt: string,
  now = new Date(),
): CchdPreviewSummary {
  const noLunchSeriesGate = buildCchdSeriesGateSummary(salesValues, opsDepartureValues, now);
  const rows = salesRows(salesValues);
  const opsIndexes = headerIndexes(opsDepartureValues[0], ['tour code', 'booking code', 'departure date', 'route', 'total pax', 'boat type']);
  if (!rows || !hasOpsHeaders(opsDepartureValues) || !opsIndexes) {
    return {
      productId: PRODUCT_ID, productCode: 'CCHL', productLabel: PRODUCT_LABEL, sourceStatus: 'invalid-headers', syncedAt,
      matchingSalesRows: 0, confirmedRowsWithValidDates: 0, newRequestRows: 0, operationsDepartureRows: 0,
      publicDates: [],
      noLunchSeriesGate,
      bookingEnabled: false,
      paymentsEnabled: false,
      reason: 'Cấu trúc tiêu đề nguồn đã thay đổi. Hệ thống đóng test và chưa mở ngày nào.',
    };
  }
  const codes = new Set(rows.map(row => row.bookingCode).filter(Boolean));
  const operationsDepartureRows = opsDepartureValues.slice(1)
    .filter(row => row.some(cell => String(cell ?? '').trim() !== ''))
    .filter(row => codes.has(String(row[opsIndexes[1]] ?? '').trim())).length;
  return {
    productId: PRODUCT_ID, productCode: 'CCHL', productLabel: PRODUCT_LABEL, sourceStatus: 'connected', syncedAt,
    matchingSalesRows: rows.length,
    confirmedRowsWithValidDates: rows.filter(row => row.status === 'confirmed' && row.departureDate !== null).length,
    newRequestRows: rows.filter(row => row.status === 'new request').length,
    operationsDepartureRows,
    publicDates: [],
    noLunchSeriesGate,
    bookingEnabled: false,
    paymentsEnabled: false,
    reason: 'Test đang đọc dữ liệu thật ở chế độ chỉ đọc. Chưa có cột xác nhận chuyến khách lẻ riêng trong Ops, nên chưa tạo ngày bán hoặc cho thanh toán.',
  };
}
