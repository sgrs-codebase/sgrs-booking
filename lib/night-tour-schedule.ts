import { NIGHT_TOUR_ID } from './night-tour.ts';

export const NIGHT_TOUR_Q1_2027_START = '2027-01-01';
export const NIGHT_TOUR_Q1_2027_END = '2027-03-31';
export const NIGHT_TOUR_DEPARTURE_TIME = '20:00';
export const NIGHT_TOUR_DAILY_CAPACITY = 60;

export interface NightTourScheduleDate {
  tourId: typeof NIGHT_TOUR_ID;
  date: string;
  departure_time: typeof NIGHT_TOUR_DEPARTURE_TIME;
  date_type: 'pre-set';
  total_slots: typeof NIGHT_TOUR_DAILY_CAPACITY;
}

export function getNightTourQ1Schedule2027(): NightTourScheduleDate[] {
  const result: NightTourScheduleDate[] = [];
  const date = new Date(`${NIGHT_TOUR_Q1_2027_START}T00:00:00Z`);
  const end = new Date(`${NIGHT_TOUR_Q1_2027_END}T00:00:00Z`);
  while (date <= end) {
    result.push({
      tourId: NIGHT_TOUR_ID,
      date: date.toISOString().slice(0, 10),
      departure_time: NIGHT_TOUR_DEPARTURE_TIME,
      date_type: 'pre-set',
      total_slots: NIGHT_TOUR_DAILY_CAPACITY,
    });
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return result;
}
