/**
 * Shared operational inventory rules for the SGRS ops portal.
 *
 * Source adapters must produce one normalized row per booking group. In
 * particular, the OPE passenger list is passenger-level and must be grouped by
 * Booking Code before it reaches this module, otherwise it would be counted
 * once for every passenger row.
 */

export const MAX_GUESTS_PER_36S_DEPARTURE = 30;
export const MAX_NIGHT_TOUR_DAILY_GUESTS = 60;

/** Every traveller, including infants, consumes one operational seat. */
export function countPassengerSeats(
  adults: unknown,
  children: unknown,
  infants: unknown,
): number {
  const counts = [adults, children, infants].map(value => {
    if (value === null || value === undefined || value === '') return 0;
    const parsed = typeof value === 'number' ? value : Number(value);
    // A malformed persisted count must close inventory rather than create
    // phantom availability. Checkout separately rejects malformed input.
    return Number.isSafeInteger(parsed) && parsed >= 0
      ? parsed
      : MAX_GUESTS_PER_36S_DEPARTURE + 1;
  });
  return counts.reduce((total, count) => total + count, 0);
}

/** True only when every submitted count is a non-negative integer. */
export function hasValidPassengerCounts(...values: unknown[]): boolean {
  return values.every(value => {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0;
  });
}

/** Clamp a departure to the operational 30-guest ceiling, failing closed. */
export function capDepartureCapacity(
  value: unknown,
  fallback = MAX_GUESTS_PER_36S_DEPARTURE,
): number {
  if (value === null || value === undefined || value === '') {
    return Number.isSafeInteger(fallback) && fallback >= 0
      ? Math.min(MAX_GUESTS_PER_36S_DEPARTURE, fallback)
      : 0;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(MAX_GUESTS_PER_36S_DEPARTURE, Math.floor(parsed));
}

/**
 * Website TourDates aggregate multiple boats operating the same public tour
 * time. Night Tour can use two boats, capped at 30 guests per boat. Other
 * products keep the existing 30-seat maximum.
 */
export function capTourDateCapacity(
  tourId: string,
  value: unknown,
  fallback = MAX_GUESTS_PER_36S_DEPARTURE,
): number {
  const maxCapacity = tourId === 'saigon-river-night'
    ? MAX_NIGHT_TOUR_DAILY_GUESTS
    : MAX_GUESTS_PER_36S_DEPARTURE;
  const safeFallback = Number.isSafeInteger(fallback) && fallback >= 0
    ? Math.min(maxCapacity, fallback)
    : 0;

  if (value === null || value === undefined || value === '') return safeFallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(maxCapacity, Math.floor(parsed));
}

export type OpsProductCode = 'CCBD' | 'CCHO' | 'CCHL' | (string & {});
export type OpsBookingMode =
  | 'SIC'
  | 'PRIVATE_OR_CHARTER'
  | 'PRIVATE_EXECUTIVE'
  | 'PRIVATE_LUXURY'
  | 'CHARTER'
  | 'CUSTOMIZED'
  | 'UNCLASSIFIED';

export type OpsBookingStatus =
  | 'NEW_REQUEST'
  | 'PENDING'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'DONE';

export type OpsBookingSegment = 'SERIES' | 'NON_SERIES' | 'UNCLASSIFIED';
export type OpsCustomerType = 'B2B' | 'B2C' | 'B2B2C' | 'UNCLASSIFIED';

export type InventoryDisposition = 'NONE' | 'HOLD' | 'CONFIRMED' | 'RELEASED';

export type OpsSource = 'SALES' | 'OPS' | 'WEB' | 'OTA';

export interface OpsDeparture {
  /** Stable internal key, created before OPE assigns a Tour Code if needed. */
  departureId: string;
  productCode: OpsProductCode;
  bookingMode: OpsBookingMode;
  date: string;
  time: string;
  boatId: string | null;
  /** Operational ceiling. Every current 36S departure is capped at 30. */
  configuredMaxGuests?: number | null;
  /** Lower product-specific ceiling, for example the 16-person Luxury cap. */
  packageMaxGuests?: number | null;
  /** Meal timing is an independent product option, not a booking channel. */
  mealOption?: 'WITH_LUNCH' | 'NO_LUNCH' | null;
  /** One retail boat can be assigned to only one meal option per date. */
  retailMealOptionSelected?: 'WITH_LUNCH' | 'NO_LUNCH' | null;
  /** Shared key joins lunch/no-lunch variants for the same retail date plan. */
  retailMealOptionPlanKey?: string | null;
  /** Củ Chi Half Day No Lunch may only be listed on a confirmed Series date. */
  seriesGated?: boolean;
  /** Derived only from a confirmed, active Series booking for this date. */
  seriesTourActive?: boolean;
  publicSaleOpen: boolean;
}

export interface OpsBookingGroup {
  /** Unique across the business source, for example source + Booking Code. */
  inventoryKey: string;
  departureId: string;
  productCode: OpsProductCode;
  bookingMode: OpsBookingMode;
  status: OpsBookingStatus;
  /** Passenger seats, including any FAM/internal guests who occupy seats. */
  seatCount: number;
  inventoryDisposition: InventoryDisposition;
  /** Required for a temporary hold. Expired or missing holds do not occupy. */
  holdUntil?: string | null;
  /** Optional audit metadata, never used to infer status or count seats. */
  source?: OpsSource;
  sourceRow?: string;
}

export interface NormalizedStatus {
  status: OpsBookingStatus;
  disposition: InventoryDisposition;
}

export interface SalesTrackerBookingInput {
  bookingCode: unknown;
  status: unknown;
  customerCategory: unknown;
  productCode: unknown;
  tourInformationType: unknown;
  quantity: unknown;
  departureDate: unknown;
  opeHandover: unknown;
  bookingSegment?: unknown;
}

export interface NormalizedSalesTrackerBooking {
  bookingCode: string;
  status: OpsBookingStatus | null;
  customerCategory: string;
  customerType: OpsCustomerType;
  productCode: string;
  bookingMode: OpsBookingMode;
  bookingSegment: OpsBookingSegment;
  seatCount: number | null;
  departureDate: string | null;
  handoverState: 'PENDING' | 'HANDED_OVER' | 'UNCLASSIFIED';
  inventoryDisposition: InventoryDisposition;
  inventoryAuthority: 'SALES' | 'OPS' | 'NONE';
  issues: string[];
}

/** Maps the approved Sales category labels without changing the source value. */
export function normalizeCustomerType(input: unknown): OpsCustomerType {
  if (typeof input !== 'string') return 'UNCLASSIFIED';
  const normalized = input.trim().toLowerCase();
  switch (normalized) {
    case 'ta/dmc':
    case 'corporate':
    case 'overseas agent': return 'B2B';
    case 'khách lẻ': return 'B2C';
    case 'ota':
    case 'concierge/affiliates': return 'B2B2C';
    default: return 'UNCLASSIFIED';
  }
}

export interface DepartureInventorySummary {
  capacity: number;
  confirmedPax: number;
  heldPax: number;
  occupiedPax: number;
  availablePax: number;
  exclusiveBookingActive: boolean;
  publicBookable: boolean;
  conflicts: string[];
}

export interface InventoryIdentityConflict {
  inventoryKey: string;
  departureIds: string[];
  reason: 'DUPLICATE_SOURCE_ROW' | 'MULTIPLE_DEPARTURES';
}

export interface RetailMealOptionPlanConflict {
  planKey: string;
  selectedOptions: Array<'WITH_LUNCH' | 'NO_LUNCH'>;
}

function isExclusiveMode(mode: OpsBookingMode): boolean {
  return mode !== 'SIC';
}

function hasActiveInventory(booking: OpsBookingGroup, nowMs: number): boolean {
  if (booking.status === 'CANCELLED' || booking.status === 'DONE') return false;

  if (booking.inventoryDisposition === 'CONFIRMED') {
    return booking.status === 'CONFIRMED';
  }
  if (booking.inventoryDisposition !== 'HOLD' || !booking.holdUntil) return false;

  const holdExpiry = Date.parse(booking.holdUntil);
  return Number.isFinite(holdExpiry) && holdExpiry > nowMs;
}

/**
 * Converts only known booking workflow labels. Unknown values remain
 * unclassified by returning null, so a free-text New Request cannot silently
 * become a confirmed inventory row.
 */
export function normalizeBookingStatus(input: unknown): OpsBookingStatus | null {
  if (typeof input !== 'string') return null;
  const normalized = input.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  switch (normalized) {
    case 'new request': return 'NEW_REQUEST';
    case 'pending': return 'PENDING';
    case 'confirmed': return 'CONFIRMED';
    case 'cancelled':
    case 'canceled': return 'CANCELLED';
    case 'done':
    case 'completed': return 'DONE';
    default: return null;
  }
}

/**
 * Keeps the sales Type field conservative. Values such as "Charter/Private"
 * are ambiguous and deliberately return UNCLASSIFIED for manual review.
 */
export function normalizeBookingMode(input: unknown): OpsBookingMode {
  if (typeof input !== 'string') return 'UNCLASSIFIED';
  const normalized = input.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  const combinedValues = normalized.split(/\s*[,|+]\s*/).filter(Boolean);
  if (
    combinedValues.includes('sic') &&
    combinedValues.every(value => value === 'sic' || value === 'fam')
  ) {
    return 'SIC';
  }
  if (
    combinedValues.includes('charter/private') &&
    combinedValues.every(value => value === 'charter/private' || value === 'fam')
  ) {
    return 'PRIVATE_OR_CHARTER';
  }
  switch (normalized) {
    case 'sic':
    case 'shared':
    case 'shared tour': return 'SIC';
    case 'private executive': return 'PRIVATE_EXECUTIVE';
    case 'private luxury': return 'PRIVATE_LUXURY';
    case 'charter': return 'CHARTER';
    case 'charter/private':
    case 'private/charter': return 'PRIVATE_OR_CHARTER';
    case 'customized':
    case 'customised': return 'CUSTOMIZED';
    default: return 'UNCLASSIFIED';
  }
}

/** Reads only the explicit Sales dropdown. Never infer Series from TA/DMC or pax count. */
export function normalizeBookingSegment(input: unknown): OpsBookingSegment {
  if (typeof input !== 'string') return 'UNCLASSIFIED';
  const normalized = input.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (normalized === 'series') return 'SERIES';
  if (normalized === 'non series') return 'NON_SERIES';
  return 'UNCLASSIFIED';
}

/**
 * Booking labels alone do not reserve seats. Hold must be explicit and have a
 * future expiry. Confirmed rows are included only when their source status is
 * Confirmed. Sales and Ops adapters can override this only after their rules
 * are confirmed against the workbook.
 */
export function normalizeStatusAndInventory(
  statusInput: unknown,
  holdUntilInput?: unknown,
  now: Date = new Date(),
): NormalizedStatus | null {
  const status = normalizeBookingStatus(statusInput);
  if (!status) return null;

  if (status === 'CANCELLED' || status === 'DONE') {
    return { status, disposition: 'RELEASED' };
  }

  if (typeof holdUntilInput === 'string' && holdUntilInput.trim()) {
    const expiry = Date.parse(holdUntilInput);
    if (Number.isFinite(expiry) && expiry > now.getTime()) {
      return { status, disposition: 'HOLD' };
    }
  }

  if (status === 'CONFIRMED') {
    return { status, disposition: 'CONFIRMED' };
  }
  return { status, disposition: 'NONE' };
}

function parseSeatCount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/,/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

function parseDepartureDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!dmy) return null;
  const day = Number(dmy[1]);
  const month = Number(dmy[2]);
  const year = Number(dmy[3]);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseHandover(value: unknown): NormalizedSalesTrackerBooking['handoverState'] {
  if (typeof value !== 'string') return 'PENDING';
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (!normalized || normalized === 'pending') return 'PENDING';
  if (normalized === 'handed over' || normalized === 'complete' || normalized === 'completed') {
    return 'HANDED_OVER';
  }
  return 'UNCLASSIFIED';
}

/** Maps a Sales row conservatively without treating New Request as a sale. */
export function normalizeSalesTrackerBooking(
  input: SalesTrackerBookingInput,
): NormalizedSalesTrackerBooking {
  const bookingCode = typeof input.bookingCode === 'string' ? input.bookingCode.trim() : '';
  const status = normalizeBookingStatus(input.status);
  const productCode = typeof input.productCode === 'string'
    ? input.productCode.trim().toUpperCase()
    : '';
  const bookingMode = normalizeBookingMode(input.tourInformationType);
  const bookingSegment = normalizeBookingSegment(input.bookingSegment);
  const customerType = normalizeCustomerType(input.customerCategory);
  const seatCount = parseSeatCount(input.quantity);
  const departureDate = parseDepartureDate(input.departureDate);
  const handoverState = parseHandover(input.opeHandover);
  const issues: string[] = [];

  if (!bookingCode) issues.push('Missing Booking Code');
  if (!status) issues.push('Unknown sales status');
  if (!productCode) issues.push('Missing product code');
  if (bookingMode === 'UNCLASSIFIED') issues.push('Booking mode needs classification');
  if (customerType === 'UNCLASSIFIED') issues.push('Customer category needs classification');
  if (seatCount === null || seatCount < 1) issues.push('Invalid passenger quantity');
  if (!departureDate) issues.push('Invalid departure date');
  if (handoverState === 'UNCLASSIFIED') issues.push('Unknown OPE Handover value');

  let inventoryDisposition: InventoryDisposition = 'NONE';
  let inventoryAuthority: NormalizedSalesTrackerBooking['inventoryAuthority'] = 'NONE';
  if (status === 'CONFIRMED' && handoverState === 'PENDING') {
    inventoryDisposition = 'CONFIRMED';
    inventoryAuthority = 'SALES';
  } else if (status === 'CONFIRMED' && handoverState === 'HANDED_OVER') {
    inventoryAuthority = 'OPS';
  } else if (status === 'CANCELLED' || status === 'DONE') {
    inventoryDisposition = 'RELEASED';
  }

  if (issues.length > 0) inventoryDisposition = 'NONE';

  return {
    bookingCode,
    status,
    customerCategory: typeof input.customerCategory === 'string' ? input.customerCategory.trim() : '',
    customerType,
    productCode: productCode || 'UNCLASSIFIED',
    bookingMode,
    bookingSegment,
    seatCount,
    departureDate,
    handoverState,
    inventoryDisposition,
    inventoryAuthority,
    issues,
  };
}

export function getDepartureCapacity(departure: OpsDeparture): number {
  const limits = [
    MAX_GUESTS_PER_36S_DEPARTURE,
    departure.configuredMaxGuests ?? MAX_GUESTS_PER_36S_DEPARTURE,
    departure.packageMaxGuests ?? MAX_GUESTS_PER_36S_DEPARTURE,
  ];

  return Math.max(0, Math.min(...limits));
}

export function hasSeriesSupportForPublicSales(departure: OpsDeparture): boolean {
  if (departure.mealOption !== 'NO_LUNCH') return true;
  return !departure.seriesGated || departure.seriesTourActive === true;
}

export function hasRetailMealOptionAssignment(departure: OpsDeparture): boolean {
  if (!departure.mealOption) return true;
  return departure.retailMealOptionSelected === departure.mealOption;
}

export function findRetailMealOptionPlanConflicts(
  departures: OpsDeparture[],
): RetailMealOptionPlanConflict[] {
  const optionsByPlan = new Map<string, Set<'WITH_LUNCH' | 'NO_LUNCH'>>();
  for (const departure of departures) {
    if (!departure.retailMealOptionPlanKey || !departure.retailMealOptionSelected) continue;
    const options = optionsByPlan.get(departure.retailMealOptionPlanKey) ?? new Set();
    options.add(departure.retailMealOptionSelected);
    optionsByPlan.set(departure.retailMealOptionPlanKey, options);
  }

  return [...optionsByPlan.entries()]
    .filter(([, options]) => options.size > 1)
    .map(([planKey, options]) => ({ planKey, selectedOptions: [...options] }));
}

/** Detects duplicate booking identities across the whole source snapshot. */
export function findInventoryIdentityConflicts(
  bookingGroups: OpsBookingGroup[],
): InventoryIdentityConflict[] {
  const byKey = new Map<string, OpsBookingGroup[]>();
  for (const booking of bookingGroups) {
    if (!booking.inventoryKey) continue;
    const rows = byKey.get(booking.inventoryKey) ?? [];
    rows.push(booking);
    byKey.set(booking.inventoryKey, rows);
  }

  const conflicts: InventoryIdentityConflict[] = [];
  for (const [inventoryKey, rows] of byKey) {
    if (rows.length < 2) continue;
    const departureIds = [...new Set(rows.map(row => row.departureId))];
    conflicts.push({
      inventoryKey,
      departureIds,
      reason: departureIds.length > 1 ? 'MULTIPLE_DEPARTURES' : 'DUPLICATE_SOURCE_ROW',
    });
  }
  return conflicts;
}

/**
 * Calculates the slot view without imposing a minimum departure threshold.
 * New Request and Pending are booking workflow labels. A group occupies slots
 * only when the source adapter sets an explicit CONFIRMED disposition or an
 * unexpired HOLD disposition.
 */
export function summarizeDepartureInventory(
  departure: OpsDeparture,
  bookingGroups: OpsBookingGroup[],
  now: Date = new Date(),
): DepartureInventorySummary {
  const capacity = getDepartureCapacity(departure);
  const conflicts: string[] = [];
  const activeGroups: OpsBookingGroup[] = [];
  const seenKeys = new Set<string>();
  const nowMs = now.getTime();

  for (const booking of bookingGroups) {
    if (booking.departureId !== departure.departureId) continue;
    if (booking.status === 'CANCELLED' || booking.status === 'DONE') continue;
    if (booking.inventoryDisposition === 'CONFIRMED' && booking.status !== 'CONFIRMED') {
      conflicts.push(`Unconfirmed booking marked as confirmed inventory on ${booking.inventoryKey || 'unknown key'}`);
      continue;
    }
    if (!hasActiveInventory(booking, nowMs)) continue;

    if (!booking.inventoryKey || seenKeys.has(booking.inventoryKey)) {
      conflicts.push('Duplicate or missing booking inventory key');
      continue;
    }
    seenKeys.add(booking.inventoryKey);

    if (booking.productCode !== departure.productCode) {
      conflicts.push(`Product mismatch on ${booking.inventoryKey}`);
      continue;
    }
    if (!booking.productCode.trim() || booking.productCode.toUpperCase() === 'UNCLASSIFIED') {
      conflicts.push(`Unclassified product on ${booking.inventoryKey}`);
      continue;
    }
    if (booking.bookingMode !== departure.bookingMode) {
      conflicts.push(`Booking-mode mismatch on ${booking.inventoryKey}`);
      continue;
    }
    if (!Number.isInteger(booking.seatCount) || booking.seatCount < 0) {
      conflicts.push(`Invalid seat count on ${booking.inventoryKey}`);
      continue;
    }
    if (booking.bookingMode === 'UNCLASSIFIED') {
      conflicts.push(`Unclassified product on ${booking.inventoryKey}`);
      continue;
    }

    activeGroups.push(booking);
  }

  const exclusiveBookingActive = activeGroups.some(group => isExclusiveMode(group.bookingMode));
  if (exclusiveBookingActive && activeGroups.length > 1) {
    conflicts.push('Exclusive booking shares a departure with another active booking');
  }

  const confirmedPax = activeGroups
    .filter(group => group.inventoryDisposition === 'CONFIRMED')
    .reduce((sum, group) => sum + group.seatCount, 0);
  const heldPax = activeGroups
    .filter(group => group.inventoryDisposition === 'HOLD')
    .reduce((sum, group) => sum + group.seatCount, 0);
  const occupiedPax = confirmedPax + heldPax;
  const availablePax = exclusiveBookingActive
    ? 0
    : Math.max(0, capacity - occupiedPax);

  return {
    capacity,
    confirmedPax,
    heldPax,
    occupiedPax,
    availablePax,
    exclusiveBookingActive,
    publicBookable: departure.publicSaleOpen &&
      hasSeriesSupportForPublicSales(departure) &&
      hasRetailMealOptionAssignment(departure) &&
      departure.bookingMode === 'SIC' &&
      !exclusiveBookingActive &&
      conflicts.length === 0 &&
      availablePax > 0,
    conflicts,
  };
}
