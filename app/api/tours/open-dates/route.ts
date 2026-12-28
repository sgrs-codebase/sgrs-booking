import { NextRequest, NextResponse } from 'next/server';
import { getOpenTourDates } from '@/lib/airtable';
import { CCHO_TOUR_ID, CCHL_TOUR_ID } from '@/lib/cchd-no-lunch-gate';
import { getCchdOptionDateSets } from '@/lib/cchd-date-release';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const tourId = searchParams.get('tourId');

    if (!tourId) {
      return NextResponse.json({ error: 'Missing tourId' }, { status: 400 });
    }

    const openDates = await getOpenTourDates(tourId);
    const publishedDates = tourId === CCHO_TOUR_ID || tourId === CCHL_TOUR_ID
      ? await (async () => {
          const allowedDateSet = new Set(
            (await getCchdOptionDateSets())[tourId === CCHO_TOUR_ID ? 'noLunchDates' : 'withLunchDates'],
          );
          return openDates.filter(row => allowedDateSet.has(row.date));
        })()
      : openDates;

    return NextResponse.json({
      openDates: publishedDates.map(d => ({
        date: d.date,
        departure_time: d.departure_time,
        date_type: d.date_type,
        total_slots: d.total_slots
      }))
    });

  } catch (error) {
    console.error('Failed to fetch open dates:', error);
    return NextResponse.json({ error: 'Failed to fetch open dates' }, { status: 500 });
  }
}
