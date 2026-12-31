import test from 'node:test';
import assert from 'node:assert/strict';
import { getNightTourQ1Schedule2027, NIGHT_TOUR_DAILY_CAPACITY, NIGHT_TOUR_DEPARTURE_TIME } from '../lib/night-tour-schedule.ts';

test('builds all 90 Night Tour departures for Q1 2027 with two-boat capacity', () => {
  const schedule = getNightTourQ1Schedule2027();
  assert.equal(schedule.length, 90);
  assert.equal(schedule[0].date, '2027-01-01');
  assert.equal(schedule.at(-1)?.date, '2027-03-31');
  assert.ok(schedule.every(row => row.departure_time === NIGHT_TOUR_DEPARTURE_TIME));
  assert.ok(schedule.every(row => row.total_slots === NIGHT_TOUR_DAILY_CAPACITY));
  assert.ok(schedule.every(row => row.tourId === 'saigon-river-night' && row.date_type === 'pre-set'));
});
