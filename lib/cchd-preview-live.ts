import 'server-only';
import { OPS_APPROVED_SOURCE_RANGES } from '@/lib/ops-google-reader';
import { readOpsSheetProjection } from '@/lib/ops-google-reader';
import { buildCchdPreviewSummary } from '@/lib/cchd-preview-summary';

const CCHD_MIRROR_ID = '1M-qvLHML6cGKx8Uq_ms4BbdtoZHM_emtHjusuaSqdx0';

export function isCchdPreviewLiveEnabled(): boolean {
  return process.env.VERCEL_ENV === 'preview' &&
    process.env.OPS_CCHD_PREVIEW_TEST_ENABLED === 'true';
}

export async function getCchdPreviewLiveStatus() {
  if (!isCchdPreviewLiveEnabled()) {
    throw new Error('CCHD live test is available only in the protected Vercel Preview environment');
  }

  if (
    process.env.OPS_SALES_SHEET_ID?.trim() !== CCHD_MIRROR_ID ||
    process.env.OPS_OPERATIONS_SHEET_ID?.trim() !== CCHD_MIRROR_ID
  ) {
    throw new Error('CCHD live test is configured for the approved booking-slot mirror only');
  }

  const projection = await readOpsSheetProjection(CCHD_MIRROR_ID, [
    ...OPS_APPROVED_SOURCE_RANGES.sales,
    ...OPS_APPROVED_SOURCE_RANGES.operationsDepartureControl,
  ]);

  return buildCchdPreviewSummary(
    projection.values[0]?.values ?? [],
    projection.values[1]?.values ?? [],
    projection.syncedAt,
  );
}
