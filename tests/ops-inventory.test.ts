import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findRetailMealOptionPlanConflicts,
  findInventoryIdentityConflicts,
  capDepartureCapacity,
  capTourDateCapacity,
  countPassengerSeats,
  getDepartureCapacity,
  normalizeBookingMode,
  normalizeBookingSegment,
  normalizeBookingStatus,
  normalizeCustomerType,
  normalizeSalesTrackerBooking,
  normalizeStatusAndInventory,
  hasValidPassengerCounts,
  summarizeDepartureInventory,
  type OpsBookingGroup,
  type OpsDeparture,
} from '../lib/ops-inventory.ts';

const now = new Date('2026-12-23T08:00:00.000Z');

function departure(overrides: Partial<OpsDeparture> = {}): OpsDeparture {
  return {
    departureId: 'CCBD|SIC|2027-02-28|08:00',
    productCode: 'CCBD',
    bookingMode: 'SIC',
    date: '2027-02-28',
    time: '08:00',
    boatId: null,
    publicSaleOpen: true,
    ...overrides,
  };
}

function booking(overrides: Partial<OpsBookingGroup> = {}): OpsBookingGroup {
  return {
    inventoryKey: 'SALES|SGRS-001',
    departureId: 'CCBD|SIC|2027-02-28|08:00',
    productCode: 'CCBD',
    bookingMode: 'SIC',
    status: 'CONFIRMED',
    seatCount: 6,
    inventoryDisposition: 'CONFIRMED',
    ...overrides,
  };
}

test('New Request and Pending do not take seats without an explicit active hold', () => {
  const result = summarizeDepartureInventory(departure(), [
    booking({ inventoryKey: 'SALES|NEW', status: 'NEW_REQUEST', inventoryDisposition: 'NONE' }),
    booking({ inventoryKey: 'SALES|PENDING', status: 'PENDING', inventoryDisposition: 'NONE' }),
  ], now);

  assert.equal(result.occupiedPax, 0);
  assert.equal(result.availablePax, 30);
  assert.equal(result.publicBookable, true);
});

test('confirmed group and explicit unexpired hold both occupy capacity', () => {
  const result = summarizeDepartureInventory(departure(), [
    booking({ inventoryKey: 'SALES|CONFIRMED', seatCount: 8 }),
    booking({
      inventoryKey: 'WEB|HOLD',
      status: 'PENDING',
      seatCount: 3,
      inventoryDisposition: 'HOLD',
      holdUntil: '2026-12-23T09:00:00.000Z',
    }),
  ], now);

  assert.equal(result.confirmedPax, 8);
  assert.equal(result.heldPax, 3);
  assert.equal(result.availablePax, 19);
});

test('does not enforce a minimum pax threshold', () => {
  const result = summarizeDepartureInventory(departure(), [
    booking({ seatCount: 4 }),
  ], now);

  assert.equal(result.occupiedPax, 4);
  assert.equal(result.availablePax, 26);
  assert.equal(result.publicBookable, true);
});

test('all travellers, including infants, occupy one capacity unit each', () => {
  assert.equal(countPassengerSeats(2, 1, 1), 4);
  assert.equal(countPassengerSeats('2', '1', '1'), 4);
  assert.ok(countPassengerSeats(2, 'broken', 0) > 30);
  assert.equal(hasValidPassengerCounts(2, 1, 1), true);
  assert.equal(hasValidPassengerCounts(1.5, 0, 0), false);
  assert.equal(hasValidPassengerCounts(-1, 0, 0), false);
});

test('public departure capacity defaults to and is capped at 30', () => {
  assert.equal(capDepartureCapacity(undefined), 30);
  assert.equal(capDepartureCapacity(35), 30);
  assert.equal(capDepartureCapacity(24), 24);
  assert.equal(capDepartureCapacity(-1), 0);
});

test('Night Tour website capacity supports two 30-seat boats, while other products remain capped at 30', () => {
  assert.equal(capTourDateCapacity('saigon-river-night', 60), 60);
  assert.equal(capTourDateCapacity('saigon-river-night', 75), 60);
  assert.equal(capTourDateCapacity('saigon-river-night', undefined), 30);
  assert.equal(capTourDateCapacity('cu-chi-binh-duong-half-wl', 60), 30);
});

test('approved Customer Categories map to B2B, B2C and B2B2C', () => {
  assert.equal(normalizeCustomerType('TA/DMC'), 'B2B');
  assert.equal(normalizeCustomerType('Corporate'), 'B2B');
  assert.equal(normalizeCustomerType('Overseas Agent'), 'B2B');
  assert.equal(normalizeCustomerType('Khách lẻ'), 'B2C');
  assert.equal(normalizeCustomerType('OTA'), 'B2B2C');
  assert.equal(normalizeCustomerType('Concierge/Affiliates'), 'B2B2C');
  assert.equal(normalizeCustomerType('unmapped'), 'UNCLASSIFIED');
});

test('Củ Chi Half Day No Lunch requires a confirmed Series date', () => {
  const noLunch = departure({
    mealOption: 'NO_LUNCH',
    retailMealOptionSelected: 'NO_LUNCH',
    seriesGated: true,
    seriesTourActive: false,
  });
  const blocked = summarizeDepartureInventory(noLunch, [], now);
  const openWithSeries = summarizeDepartureInventory({ ...noLunch, seriesTourActive: true }, [], now);
  const withLunch = summarizeDepartureInventory({
    ...noLunch,
    mealOption: 'WITH_LUNCH',
    retailMealOptionSelected: 'WITH_LUNCH',
    seriesTourActive: false,
  }, [], now);

  assert.equal(blocked.publicBookable, false);
  assert.equal(openWithSeries.publicBookable, true);
  assert.equal(withLunch.publicBookable, true);
});

test('with-lunch and no-lunch departures use separate 30-pax boat ledgers', () => {
  const noLunch = departure({
    departureId: 'CCHD|NO_LUNCH|2027-02-28',
    mealOption: 'NO_LUNCH',
    retailMealOptionSelected: 'NO_LUNCH',
    seriesGated: true,
    seriesTourActive: true,
    boatId: 'BOAT-A',
  });
  const withLunch = departure({
    departureId: 'CCHD|WITH_LUNCH|2027-02-28',
    mealOption: 'WITH_LUNCH',
    retailMealOptionSelected: 'WITH_LUNCH',
    boatId: 'BOAT-B',
  });
  const noLunchSummary = summarizeDepartureInventory(noLunch, [
    booking({ departureId: noLunch.departureId, seatCount: 25 }),
  ], now);
  const withLunchSummary = summarizeDepartureInventory(withLunch, [
    booking({ departureId: withLunch.departureId, seatCount: 18 }),
  ], now);

  assert.equal(noLunchSummary.capacity, 30);
  assert.equal(noLunchSummary.availablePax, 5);
  assert.equal(withLunchSummary.capacity, 30);
  assert.equal(withLunchSummary.availablePax, 12);
});

test('a date cannot open both retail meal options on the same retail boat', () => {
  const noLunch = departure({
    mealOption: 'NO_LUNCH',
    retailMealOptionSelected: 'WITH_LUNCH',
    seriesGated: true,
    seriesTourActive: true,
  });
  const withLunch = departure({
    mealOption: 'WITH_LUNCH',
    retailMealOptionSelected: 'WITH_LUNCH',
  });

  assert.equal(summarizeDepartureInventory(noLunch, [], now).publicBookable, false);
  assert.equal(summarizeDepartureInventory(withLunch, [], now).publicBookable, true);
  assert.deepEqual(findRetailMealOptionPlanConflicts([
    { ...noLunch, retailMealOptionPlanKey: 'CCHD|2027-02-28' },
    { ...withLunch, retailMealOptionPlanKey: 'CCHD|2027-02-28' },
  ]), []);
});

test('conflicting retail meal assignments on a date are surfaced', () => {
  const planKey = 'CCHD|2027-03-01';
  const conflicts = findRetailMealOptionPlanConflicts([
    departure({
      mealOption: 'NO_LUNCH',
      retailMealOptionSelected: 'NO_LUNCH',
      retailMealOptionPlanKey: planKey,
    }),
    departure({
      mealOption: 'WITH_LUNCH',
      retailMealOptionSelected: 'WITH_LUNCH',
      retailMealOptionPlanKey: planKey,
    }),
  ]);

  assert.deepEqual(conflicts, [{
    planKey,
    selectedOptions: ['NO_LUNCH', 'WITH_LUNCH'],
  }]);
});

test('capacity cannot exceed 30 and can respect a lower package cap', () => {
  assert.equal(getDepartureCapacity(departure({ configuredMaxGuests: 36 })), 30);
  assert.equal(getDepartureCapacity(departure({ configuredMaxGuests: 30, packageMaxGuests: 16 })), 16);
});

test('cancelled, done, and expired holds are excluded', () => {
  const result = summarizeDepartureInventory(departure(), [
    booking({ inventoryKey: 'SALES|CANCELLED', status: 'CANCELLED', inventoryDisposition: 'RELEASED' }),
    booking({ inventoryKey: 'OPS|DONE', status: 'DONE', inventoryDisposition: 'RELEASED' }),
    booking({
      inventoryKey: 'WEB|EXPIRED',
      status: 'PENDING',
      inventoryDisposition: 'HOLD',
      holdUntil: '2026-12-23T07:00:00.000Z',
    }),
  ], now);

  assert.equal(result.occupiedPax, 0);
});

test('product and mode mismatches are not silently counted', () => {
  const result = summarizeDepartureInventory(departure(), [
    booking({ inventoryKey: 'SALES|OTHER-PRODUCT', productCode: 'CCHO' }),
    booking({ inventoryKey: 'SALES|OTHER-MODE', bookingMode: 'PRIVATE_EXECUTIVE' }),
  ], now);

  assert.equal(result.occupiedPax, 0);
  assert.equal(result.publicBookable, false);
  assert.equal(result.conflicts.length, 2);
});

test('Charter/Private stays in its own exclusive inventory mode', () => {
  assert.equal(normalizeBookingMode('Charter/Private'), 'PRIVATE_OR_CHARTER');
  assert.equal(normalizeBookingMode('Charter/Private, FAM'), 'PRIVATE_OR_CHARTER');
  assert.equal(normalizeBookingMode('Private Executive'), 'PRIVATE_EXECUTIVE');
  assert.equal(normalizeBookingMode('SIC, FAM'), 'SIC');
  assert.equal(normalizeBookingMode('SIC'), 'SIC');
});

test('only the explicit Sales Booking Segment value can identify Series', () => {
  assert.equal(normalizeBookingSegment('Series'), 'SERIES');
  assert.equal(normalizeBookingSegment('Non-series'), 'NON_SERIES');
  assert.equal(normalizeBookingSegment('TA/DMC'), 'UNCLASSIFIED');
  assert.equal(normalizeBookingSegment(''), 'UNCLASSIFIED');

  const result = normalizeSalesTrackerBooking({
    bookingCode: 'ABC-SERIES',
    status: 'Confirmed',
    customerCategory: 'TA/DMC',
    productCode: 'CCBD',
    tourInformationType: 'Private Executive',
    quantity: 12,
    departureDate: '28/02/2027',
    opeHandover: 'Pending',
    bookingSegment: 'Series',
  });
  assert.equal(result.bookingSegment, 'SERIES');
  assert.equal(result.inventoryDisposition, 'CONFIRMED');
});

test('booking workflow labels remain separate from inventory disposition', () => {
  assert.equal(normalizeBookingStatus('New Request'), 'NEW_REQUEST');
  assert.equal(normalizeBookingStatus('Pending'), 'PENDING');
  assert.deepEqual(
    normalizeStatusAndInventory('New Request', undefined, now),
    { status: 'NEW_REQUEST', disposition: 'NONE' },
  );
  assert.deepEqual(
    normalizeStatusAndInventory('Cancelled', undefined, now),
    { status: 'CANCELLED', disposition: 'RELEASED' },
  );
});

test('exclusive modes cannot share a departure', () => {
  const privateDeparture = departure({
    departureId: 'CCBD|PRIVATE_EXECUTIVE|2027-02-28|08:00',
    bookingMode: 'PRIVATE_EXECUTIVE',
  });
  const result = summarizeDepartureInventory(privateDeparture, [
    booking({
      inventoryKey: 'SALES|P1',
      departureId: privateDeparture.departureId,
      bookingMode: 'PRIVATE_EXECUTIVE',
    }),
    booking({
      inventoryKey: 'SALES|P2',
      departureId: privateDeparture.departureId,
      bookingMode: 'PRIVATE_EXECUTIVE',
    }),
  ], now);

  assert.equal(result.exclusiveBookingActive, true);
  assert.equal(result.publicBookable, false);
  assert.ok(result.conflicts.some(conflict => conflict.includes('Exclusive booking')));
});

test('a booking repeated across sources and departures is flagged for reconciliation', () => {
  const conflicts = findInventoryIdentityConflicts([
    booking({ inventoryKey: 'BOOKING|SGRS-002' }),
    booking({
      inventoryKey: 'BOOKING|SGRS-002',
      departureId: 'CCBD|SIC|2027-03-01|08:00',
    }),
  ]);

  assert.deepEqual(conflicts, [{
    inventoryKey: 'BOOKING|SGRS-002',
    departureIds: ['CCBD|SIC|2027-02-28|08:00', 'CCBD|SIC|2027-03-01|08:00'],
    reason: 'MULTIPLE_DEPARTURES',
  }]);
});

test('Sales New Request is visible but does not enter confirmed inventory', () => {
  const result = normalizeSalesTrackerBooking({
    bookingCode: 'ABC-123',
    status: 'New Request',
    customerCategory: 'TA/DMC',
    productCode: 'CCBD',
    tourInformationType: 'Private Executive',
    quantity: '8',
    departureDate: '28/02/2027',
    opeHandover: 'Pending',
  });

  assert.equal(result.status, 'NEW_REQUEST');
  assert.equal(result.bookingMode, 'PRIVATE_EXECUTIVE');
  assert.equal(result.inventoryDisposition, 'NONE');
  assert.equal(result.inventoryAuthority, 'NONE');
  assert.equal(result.departureDate, '2027-02-28');
});

test('Sales confirmation stops counting after handover so Operations becomes authoritative', () => {
  const result = normalizeSalesTrackerBooking({
    bookingCode: 'ABC-124',
    status: 'Confirmed',
    customerCategory: 'TA/DMC',
    productCode: 'CCBD',
    tourInformationType: 'SIC, FAM',
    quantity: '7',
    departureDate: '2027-02-28',
    opeHandover: 'Handed Over',
  });

  assert.equal(result.bookingMode, 'SIC');
  assert.equal(result.inventoryDisposition, 'NONE');
  assert.equal(result.inventoryAuthority, 'OPS');
  assert.deepEqual(result.issues, []);
});

test('Sales Charter/Private cannot silently occupy an SIC departure', () => {
  const result = normalizeSalesTrackerBooking({
    bookingCode: 'ABC-125',
    status: 'Confirmed',
    customerCategory: 'TA/DMC',
    productCode: 'CCBD',
    tourInformationType: 'Charter/Private',
    quantity: 12,
    departureDate: '28/02/2027',
    opeHandover: 'Pending',
  });

  assert.equal(result.bookingMode, 'PRIVATE_OR_CHARTER');
  assert.equal(result.inventoryDisposition, 'CONFIRMED');
  assert.deepEqual(result.issues, []);

  const sicDeparture = departure({ bookingMode: 'SIC' });
  const mismatched = summarizeDepartureInventory(sicDeparture, [
    booking({ bookingMode: 'PRIVATE_OR_CHARTER' }),
  ], now);
  assert.equal(mismatched.publicBookable, false);
  assert.ok(mismatched.conflicts.some(conflict => conflict.includes('Booking-mode mismatch')));
});
