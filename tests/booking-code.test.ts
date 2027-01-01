import test from 'node:test';
import assert from 'node:assert/strict';
import { customerCodeOptions, formatBookingCode, formatOpsTourCode, isCanonicalBookingCode, toOnePayTxnReference } from '../lib/booking-code.ts';

test('formats retail and partner booking codes with the shared five-digit sequence', () => {
  assert.equal(formatBookingCode({ mode: 'SIC', serviceTier: '', customerCode: 'FIT', departureDate: '2027-02-28', sequence: 44 }), 'FIT270228-00044');
  assert.equal(formatBookingCode({ mode: 'PRI', serviceTier: 'EXE', customerCode: 'TOI', departureDate: '2027-03-01', sequence: 45 }), 'PRI-EXE-TOI270301-00045');
  assert.equal(formatBookingCode({ mode: 'CHA', serviceTier: 'LUX', customerCode: 'FIT', departureDate: '2027-03-01', sequence: 46 }), 'CHA-LUX-FIT270301-00046');
});

test('rejects invalid partner codes, dates and sequence values', () => {
  assert.throws(() => formatBookingCode({ mode: 'SIC', serviceTier: '', customerCode: 'FIT1', departureDate: '2027-02-28', sequence: 44 }));
  assert.throws(() => formatBookingCode({ mode: 'SIC', serviceTier: '', customerCode: 'FIT', departureDate: '2027-02-30', sequence: 44 }));
  assert.throws(() => formatBookingCode({ mode: 'SIC', serviceTier: '', customerCode: 'FIT', departureDate: '2027-02-28', sequence: 0 }));
});

test('identifies canonical SGRS booking codes while preserving channel in registry metadata', () => {
  assert.equal(isCanonicalBookingCode('FIT270101-00044'), true);
  assert.equal(isCanonicalBookingCode('PRI-EXE-TOI270301-00045'), true);
  assert.equal(isCanonicalBookingCode('WEB.SGRN.270101.001'), false);
  assert.equal(toOnePayTxnReference('FIT270101-00044'), 'FIT27010100044');
});

test('uses OPE route, boat and date pattern with a time suffix only when needed', () => {
  assert.equal(formatOpsTourCode({ productCode: 'CCHL', boatCode: '36S02', departureDate: '2027-02-28' }), 'CCHL.36S02.270228');
  assert.equal(formatOpsTourCode({ productCode: 'CCHL', boatCode: '36S02', departureDate: '2027-02-28', departureTime: '12:00', includeTime: true }), 'CCHL.36S02.270228.1200');
});

test('returns approved customer IDs and keeps Unclassified from receiving an arbitrary ID', () => {
  assert.deepEqual(customerCodeOptions('Khách lẻ'), [{ name: 'Khách lẻ / FIT', category: 'B2C', id: 'FIT' }]);
  assert.ok(customerCodeOptions('TA/DMC').some(row => row.id === 'TOI'));
  assert.ok(customerCodeOptions('OTA').every(row => row.category === 'OTA'));
  assert.deepEqual(customerCodeOptions('Unclassified'), []);
});
