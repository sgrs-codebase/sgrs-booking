import 'server-only';
import {
  OPS_APPROVED_SOURCE_RANGES,
  readOpsSheetProjection,
} from '@/lib/ops-google-reader';
import { OpsAirtableReadError, readOpsWebsiteProjection } from '@/lib/ops-airtable-reader';

export interface OpsSourceHealthItem {
  key: 'sales' | 'operations' | 'website';
  label: string;
  status: 'connected' | 'not-configured' | 'error';
  rowCount?: number;
  syncedAt?: string;
  detail?: string;
}

export interface OpsSourceHealth {
  sources: OpsSourceHealthItem[];
  seriesMarkerConfigured: boolean;
  checkedAt: string;
}

function countDataRows(range: { values?: unknown[][] } | undefined): number {
  if (!range?.values) return 0;
  return range.values.slice(1).filter(row => row.some(cell => String(cell ?? '').trim() !== '')).length;
}

function missingConfig(label: string, key: OpsSourceHealthItem['key']): OpsSourceHealthItem {
  return { key, label, status: 'not-configured', detail: 'Quản trị viên cần cấu hình quyền đọc.' };
}

async function probeSalesSheet(): Promise<{ item: OpsSourceHealthItem; seriesMarkerConfigured: boolean }> {
  const spreadsheetId = process.env.OPS_SALES_SHEET_ID?.trim();
  if (
    !spreadsheetId ||
    !process.env.OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL ||
    !process.env.OPS_GCP_WIF_AUDIENCE
  ) {
    return { item: missingConfig('Sales tracker', 'sales'), seriesMarkerConfigured: false };
  }
  try {
    const projection = await readOpsSheetProjection(spreadsheetId, OPS_APPROVED_SOURCE_RANGES.sales);
    const markerHeader = String(projection.values[0]?.values?.[0]?.[9] ?? '').trim().toLowerCase();
    return {
      item: {
        key: 'sales',
        label: 'Sales tracker',
        status: 'connected',
        rowCount: countDataRows(projection.values[0]),
        syncedAt: projection.syncedAt,
      },
      seriesMarkerConfigured: ['series', 'series flag', 'booking segment', 'customer segment']
        .includes(markerHeader),
    };
  } catch {
    return {
      item: { key: 'sales', label: 'Sales tracker', status: 'error', detail: 'Không đọc được sheet bằng quyền hiện tại.' },
      seriesMarkerConfigured: false,
    };
  }
}

async function probeOperationsSheet(): Promise<OpsSourceHealthItem> {
  const spreadsheetId = process.env.OPS_OPERATIONS_SHEET_ID?.trim();
  if (
    !spreadsheetId ||
    !process.env.OPS_GOOGLE_SERVICE_ACCOUNT_EMAIL ||
    !process.env.OPS_GCP_WIF_AUDIENCE
  ) return missingConfig('Operations booking master', 'operations');
  try {
    const projection = await readOpsSheetProjection(spreadsheetId, [
      ...OPS_APPROVED_SOURCE_RANGES.operationsPassengerList,
      ...OPS_APPROVED_SOURCE_RANGES.operationsDepartureControl,
    ]);
    const passengerRows = countDataRows(projection.values[0]);
    const departureRows = countDataRows(projection.values[1]);
    return {
      key: 'operations',
      label: 'Operations booking master',
      status: 'connected',
      rowCount: passengerRows + departureRows,
      syncedAt: projection.syncedAt,
      detail: passengerRows + ' dòng hành khách đã ẩn danh, ' + departureRows + ' dòng departure control',
    };
  } catch {
    return { key: 'operations', label: 'Operations booking master', status: 'error', detail: 'Không đọc được sheet bằng quyền hiện tại.' };
  }
}

function airtableFailureDetail(error: unknown): string {
  if (!(error instanceof OpsAirtableReadError)) {
    return 'Kết nối Airtable gặp lỗi không phân loại được. Kiểm tra cấu hình Preview và khả năng kết nối.';
  }

  const tableLabel = error.table + ' · ';
  switch (error.statusCode) {
    case 401:
      return tableLabel + 'Airtable từ chối xác thực (401). Kiểm tra token trong Preview.';
    case 403:
      return tableLabel + 'Airtable từ chối quyền (403). Kiểm tra scope và base được cấp cho token.';
    case 404:
      return tableLabel + 'Không tìm thấy base hoặc bảng (404). Kiểm tra Base ID và tên bảng.';
    case 422:
      return tableLabel + 'Trường hoặc công thức truy vấn không khớp schema (422). Kiểm tra tên field được yêu cầu.';
    case 429:
      return tableLabel + 'Airtable giới hạn tần suất truy vấn (429). Thử đồng bộ lại sau.';
    default:
      if (error.statusCode && error.statusCode >= 500) {
        return tableLabel + 'Airtable đang gặp lỗi máy chủ (' + error.statusCode + '). Thử lại sau.';
      }
      return tableLabel + 'Kết nối hoặc cấu hình Airtable chưa xác định được lỗi.';
  }
}

async function probeWebsite(): Promise<OpsSourceHealthItem> {
  if (!process.env.OPS_AIRTABLE_READ_TOKEN || !process.env.OPS_AIRTABLE_BASE_ID) {
    return missingConfig('Website booking · Airtable', 'website');
  }
  try {
    const projection = await readOpsWebsiteProjection();
    return {
      key: 'website',
      label: 'Website booking · Airtable',
      status: 'connected',
      rowCount: projection.orders.length + projection.tourDates.length,
      syncedAt: projection.syncedAt,
      detail: projection.orders.length + ' booking đang giữ slot, ' + projection.tourDates.length + ' ngày bán',
    };
  } catch (error) {
    return {
      key: 'website',
      label: 'Website booking · Airtable',
      status: 'error',
      detail: airtableFailureDetail(error),
    };
  }
}

/** Returns connection diagnostics only. It never returns raw booking rows. */
export async function getOpsSourceHealth(): Promise<OpsSourceHealth> {
  const [sales, operations, website] = await Promise.all([
    probeSalesSheet(),
    probeOperationsSheet(),
    probeWebsite(),
  ]);
  return {
    sources: [sales.item, operations, website],
    seriesMarkerConfigured: sales.seriesMarkerConfigured,
    checkedAt: new Date().toISOString(),
  };
}
