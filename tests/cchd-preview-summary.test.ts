import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCchdPreviewSummary } from '../lib/cchd-preview-summary.ts';

const salesHeaders = [
  'Booking Code', 'Sales Status', 'Customer Category', 'Product Code', 'Booking Mode',
  'Pax', 'Departure Date', 'OPE Handover', 'Handover Date', 'Booking Segment',
];
const opsHeaders = ['Tour Code', 'Booking Code', 'Departure Date', 'Route', 'Total Pax', 'Boat Type'];
const syncedAt = '2026-12-28T08:00:00.000Z';

test('CCHL summary counts safe aggregates and never opens public dates', () => {
  const result = buildCchdPreviewSummary([
    salesHeaders,
    ['REQ-1', 'New Request', 'TA/DMC', 'CCHL', 'Charter/Private', '8-24', '08/2027', 'Pending', '', 'Non-series'],
    ['CONF-2', 'Confirmed', 'TA/DMC', 'CCHL', 'SIC', '8', '28/02/2027', 'Pending', '', 'Non-series'],
    ['OTHER-3', 'Confirmed', 'TA/DMC', 'CCHD', 'SIC', '4', '01/03/2027', 'Pending', '', 'Non-series'],
  ], [opsHeaders], syncedAt);

  assert.equal(result.sourceStatus, 'connected');
  assert.equal(result.matchingSalesRows, 2);
  assert.equal(result.newRequestRows, 1);
  assert.equal(result.confirmedRowsWithValidDates, 1);
  assert.equal(result.operationsDepartureRows, 0);
  assert.deepEqual(result.publicDates, []);
  assert.equal(result.noLunchSeriesGate.status, 'connected');
  assert.deepEqual(result.noLunchSeriesGate.eligibleDates, []);
  assert.equal(result.bookingEnabled, false);
  assert.equal(result.paymentsEnabled, false);
});

test('invalid or changed source headers fail closed', () => {
  const result = buildCchdPreviewSummary([
    ['Booking Code', 'Status', 'Product'],
    ['REQ-1', 'Confirmed', 'CCHL'],
  ], [opsHeaders], syncedAt);

  assert.equal(result.sourceStatus, 'invalid-headers');
  assert.deepEqual(result.publicDates, []);
  assert.equal(result.noLunchSeriesGate.status, 'invalid-headers');
  assert.deepEqual(result.noLunchSeriesGate.eligibleDates, []);
  assert.equal(result.bookingEnabled, false);
  assert.equal(result.paymentsEnabled, false);
});
