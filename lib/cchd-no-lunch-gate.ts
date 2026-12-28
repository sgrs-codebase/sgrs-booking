import 'server-only';
import { getCchdPreviewLiveStatus, isCchdPreviewLiveEnabled } from '@/lib/cchd-preview-live';

export const CCHL_TOUR_ID = 'cu-chi-binh-duong-half-wl';
export const CCHO_TOUR_ID = 'cu-chi-binh-duong-half-nl';
export const CCHO_PUBLIC_PRICE_VND = 4_050_000;

export interface CchdNoLunchGateDecision {
  enabled: boolean;
  dateEligible: boolean;
  eligibleDates: string[];
  reason: string;
  sourceStatus: 'connected' | 'disabled' | 'error';
}

/**
 * The Sales mirror is deliberately available to this gate only in the
 * protected Preview environment. Production stays closed until a separate
 * production data-access approval and deployment are completed.
 */
export async function getCchdNoLunchGateDecision(date?: string): Promise<CchdNoLunchGateDecision> {
  if (!isCchdPreviewLiveEnabled()) {
    return {
      enabled: false,
      dateEligible: false,
      eligibleDates: [],
      reason: 'No Lunch chưa được kết nối với nguồn Series ở môi trường này.',
      sourceStatus: 'disabled',
    };
  }

  try {
    const summary = await getCchdPreviewLiveStatus();
    const gate = summary.noLunchSeriesGate;
    if (gate.status !== 'connected') {
      return {
        enabled: false,
        dateEligible: false,
        eligibleDates: [],
        reason: gate.reason,
        sourceStatus: 'error',
      };
    }
    const dateEligible = Boolean(date && gate.eligibleDates.includes(date));
    return {
      enabled: gate.eligibleDates.length > 0,
      dateEligible,
      eligibleDates: gate.eligibleDates,
      reason: gate.reason,
      sourceStatus: 'connected',
    };
  } catch {
    return {
      enabled: false,
      dateEligible: false,
      eligibleDates: [],
      reason: 'Không đọc được Sales mirror. No Lunch giữ trạng thái đóng.',
      sourceStatus: 'error',
    };
  }
}
