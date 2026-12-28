import { NextResponse } from 'next/server';
import { getToursFromAirtable } from '@/lib/airtable';
import { getCchdOptionDateSets } from '@/lib/cchd-date-release';
import {
  CCHO_PUBLIC_PRICE_VND,
  CCHO_TOUR_ID,
  CCHL_TOUR_ID,
} from '@/lib/cchd-no-lunch-gate';

export const dynamic = 'force-dynamic';

export async function GET() {
  const previewOnly = process.env.VERCEL_ENV === 'preview';
  try {
    const [tours, dateSets] = await Promise.all([
      getToursFromAirtable(),
      getCchdOptionDateSets(),
    ]);
    const withLunchTour = tours.find(tour => tour.id === CCHL_TOUR_ID);
    const noLunchTour = tours.find(tour => tour.id === CCHO_TOUR_ID);
    const noLunchDates = noLunchTour ? dateSets.noLunchDates : [];

    let noLunchReason = 'No Lunch chỉ mở khi có Series confirmed, một TourDate CCHO riêng và không trùng lựa chọn With Lunch cùng ngày.';
    if (!noLunchTour) {
      noLunchReason = 'No Lunch chưa có product record trong Airtable Tours.';
    } else if (dateSets.conflictDates.length > 0) {
      noLunchReason = 'Có ngày đang được cấu hình đồng thời cho cả hai lựa chọn. Các ngày trùng được đóng để Ops rà soát.';
    } else if (noLunchDates.length === 0) {
      noLunchReason = 'Chưa có Series date đủ điều kiện đồng thời có CCHO TourDate được mở.';
    }

    return NextResponse.json({
      withLunch: {
        tourId: CCHL_TOUR_ID,
        configured: Boolean(withLunchTour),
        adultPriceVnd: withLunchTour?.adultPrice ?? 4_300_000,
      },
      noLunch: {
        tourId: CCHO_TOUR_ID,
        configured: Boolean(noLunchTour),
        adultPriceVnd: noLunchTour?.adultPrice ?? CCHO_PUBLIC_PRICE_VND,
        // Preview can show the customer-facing option and timetable without
        // inventing operating dates or enabling checkout. Production still
        // requires the configured product plus a confirmed Series date.
        enabled: previewOnly || Boolean(noLunchTour && noLunchDates.length > 0),
        eligibleDates: noLunchDates,
        reason: previewOnly
          ? 'Preview flow only. No departure dates, bookings, or payments are enabled.'
          : noLunchReason,
      },
      previewOnly,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({
      withLunch: { tourId: CCHL_TOUR_ID, configured: false, adultPriceVnd: 4_300_000 },
      noLunch: {
        tourId: CCHO_TOUR_ID,
        configured: false,
        adultPriceVnd: CCHO_PUBLIC_PRICE_VND,
        enabled: previewOnly,
        eligibleDates: [],
        reason: previewOnly
          ? 'Preview flow only. No departure dates, bookings, or payments are enabled.'
          : 'Không đọc được nguồn booking hoặc Sales mirror. No Lunch giữ trạng thái đóng.',
      },
      previewOnly,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
}
