import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCchdSeriesGateSummary } from '../lib/cchd-series-gate.ts';

const salesHeaders = [
  'Booking Code', 'Sales Status', 'Customer Category', 'Product Code', 'Booking Mode',
  'Pax', 'Departure Date', 'OPE Handover', 'Handover Date', 'Booking Segment',
];
const opsHeaders = ['Tour Code', 'Booking Code', 'Departure Date', 'Route', 'Total Pax', 'Boat Type'];
const now = new Date('2026-12-28T04:00:00.000Z');

test('only an explicitly confirmed future Series Cu Chi row gates No Lunch', () => {
  const result = buildCchdSeriesGateSummary([
    salesHeaders,
    ['NEW', 'New Request', 'TA/DMC', 'CCBD', 'Charter/Private', '8-24', '28/02/2027', 'Pending', '', 'Series'],
    ['PENDING', 'Pending', 'TA/DMC', 'CCHL', 'SIC', '6', '28/02/2027', 'Pending', '', 'Series'],
    ['WRONG-PRODUCT', 'Confirmed', 'TA/DMC', 'VST', 'Private', '6', '28/02/2027', 'Pending', '', 'Series'],
    ['ZERO-LOWER', 'Confirmed', 'TA/DMC', 'CCHL', 'Private', '0-24', '28/02/2027', 'Pending', '', 'Series'],
    ['OVER-CAPACITY', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '30-34', '28/02/2027', 'Pending', '', 'Series'],
    ['OK-1', 'Confirmed', 'TA/DMC', 'CCBD', 'Charter/Private', '8-24', '28/02/2027', 'Pending', '', 'Series'],
  ], [opsHeaders], now);

  assert.equal(result.status, 'connected');
  assert.equal(result.seriesMarkerConfigured, true);
  assert.equal(result.confirmedSeriesBookings, 1);
  assert.deepEqual(result.eligibleDates, ['2027-02-28']);
});

test('a handed-over Series row must reconcile to the same Ops Booking Code and date', () => {
  const result = buildCchdSeriesGateSummary([
    salesHeaders,
    ['OPS-MISSING', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '12', '28/02/2027', 'Handed Over', '', 'Series'],
    ['OPS-MATCH', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '10', '01/03/2027', 'Handed Over', '', 'Series'],
  ], [
    opsHeaders,
    ['T-1', 'OPS-MATCH', '01/03/2027', 'Cu Chi', '10', '36S'],
  ], now);

  assert.equal(result.confirmedSeriesBookings, 1);
  assert.deepEqual(result.eligibleDates, ['2027-03-01']);
});

test('past dates, cancelled rows, missing segment, and changed headers fail closed', () => {
  const result = buildCchdSeriesGateSummary([
    salesHeaders,
    ['PAST', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '10', '01/01/2026', 'Pending', '', 'Series'],
    ['CANCELLED', 'Cancelled', 'TA/DMC', 'CCBD', 'Private', '10', '01/03/2027', 'Pending', '', 'Series'],
    ['NO-SEGMENT', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '10', '01/03/2027', 'Pending', '', ''],
  ], [opsHeaders], now);
  const invalid = buildCchdSeriesGateSummary([['Booking Code', 'Status']], [opsHeaders], now);

  assert.deepEqual(result.eligibleDates, []);
  assert.equal(result.confirmedSeriesBookings, 0);
  assert.equal(invalid.status, 'invalid-headers');
  assert.deepEqual(invalid.eligibleDates, []);
});

test('uses the Vietnam calendar day and rejects an already elapsed local date', () => {
  const result = buildCchdSeriesGateSummary([
    salesHeaders,
    ['VN-TODAY', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '30', '29/12/2026', 'Pending', '', 'Series'],
    ['TWO-DIGIT-YEAR', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '6', '30/12/26', 'Pending', '', 'Series'],
    ['VN-YESTERDAY', 'Confirmed', 'TA/DMC', 'CCBD', 'Private', '12', '28/12/2026', 'Pending', '', 'Series'],
  ], [opsHeaders], new Date('2026-12-28T18:00:00.000Z'));

  assert.deepEqual(result.eligibleDates, ['2026-12-29', '2026-12-30']);
  assert.equal(result.confirmedSeriesBookings, 2);
});
