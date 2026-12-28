import type { TourRecord } from '@/lib/airtable';

/**
 * Public-facing Night Tour content for the booking site.
 * Availability remains closed until Operations creates TourDate records.
 */
export const NIGHT_TOUR_ID = 'saigon-river-night';

export const NIGHT_TOUR_FALLBACK: TourRecord = {
  id: NIGHT_TOUR_ID,
  name: 'Saigon River Night Tour',
  subtitle: 'The City, Reimagined After Dark',
  type: 'Night tour',
  bookingType: 'day-tour',
  duration: '1 hour 45 minutes',
  image: '/images/saigon-river-night/hero.png',
  codeName: 'SGRN',
  tag: 'Speedboat Tour',
  adultPrice: 899_000,
  childPrice: 899_000,
  infantPrice: 0,
  includes: [
    'Round-trip speedboat journey from Bach Dang Wharf',
    'Welcome drink and drinking water',
    'Onboard light refreshments',
    'Life jacket and safety briefing',
    'Riverfront stories and city views',
    'Cold towel on return',
  ],
  excludes: [],
  notes: [
    'Please arrive at Bach Dang Wharf by 7:45 PM for the 8:00 PM departure.',
    'The route and turnaround area may be adjusted according to river conditions and navigational safety.',
    'The tour is approximately 1 hour 45 minutes and is expected to return around 9:30 PM.',
  ],
  startTimes: ['20:00'],
};
