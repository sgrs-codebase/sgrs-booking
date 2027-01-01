import 'server-only';
import Airtable from 'airtable';
import { capTourDateCapacity, countPassengerSeats } from '@/lib/ops-inventory';

export interface OpsWebsiteOrder {
  orderId: string;
  tourId: string;
  travelDate: string;
  departureTime: string;
  seatCount: number;
  bookingStatus: string;
  paymentStatus: string;
}

export interface OpsWebsiteTourDate {
  tourId: string;
  date: string;
  departureTime: string;
  configuredCapacity: number;
}

export interface OpsWebsiteProjection {
  orders: OpsWebsiteOrder[];
  tourDates: OpsWebsiteTourDate[];
  syncedAt: string;
}

type OpsAirtableTable = 'Orders' | 'TourDates';

/** Sanitized failure metadata for internal source-health diagnostics. */
export class OpsAirtableReadError extends Error {
  readonly statusCode?: number;

  constructor(readonly table: OpsAirtableTable, cause: unknown) {
    super('Unable to read Airtable table ' + table);
    this.name = 'OpsAirtableReadError';
    const statusCode = (cause as { statusCode?: unknown } | null)?.statusCode;
    if (typeof statusCode === 'number') this.statusCode = statusCode;
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Missing required environment variable: ' + name);
  return value;
}

function activeWebsiteOrdersFormula(now: Date): string {
  const cardHoldMinutes = Number(process.env.CARD_SLOT_HOLD_MINUTES || 30);
  const qrHoldHours = Number(process.env.QR_SLOT_HOLD_HOURS || 72);
  const cardCutoff = new Date(now.getTime() - cardHoldMinutes * 60_000).toISOString();
  const qrCutoff = new Date(now.getTime() - qrHoldHours * 60 * 60_000).toISOString();

  return [
    'OR(',
    "  {payment_status} = 'paid',",    "  AND({payment_status} = 'pending', {PaymentStatus} = 'QR Pending', IS_AFTER({created_at}, '" + qrCutoff + "'))," ,
    "  AND({payment_status} = 'pending', {PaymentStatus} != 'QR Pending', IS_AFTER({created_at}, '" + cardCutoff + "'))",
    ')',
  ].join('\n');
}

/** Reads only approved inventory fields. Guest identity fields are never requested. */
export async function readOpsWebsiteProjection(now = new Date()): Promise<OpsWebsiteProjection> {
  const token = requiredEnv('OPS_AIRTABLE_READ_TOKEN');
  const baseId = requiredEnv('OPS_AIRTABLE_BASE_ID');
  const base = new Airtable({ apiKey: token }).base(baseId);
  const orderFields = [
    'OrderID', 'TourID', 'TravelDate', 'DepartureTime',
    'Adults', 'Children', 'Infants', 'booking_status', 'payment_status', 'PaymentStatus', 'created_at',
  ];
  const tourDateFields = ['tourId', 'date', 'departure_time', 'total_slots'];
  const [orderRecords, dateRecords] = await Promise.all([
    base('Orders').select({
      fields: orderFields,
      filterByFormula: activeWebsiteOrdersFormula(now),
    }).all().catch(error => { throw new OpsAirtableReadError('Orders', error); }),
    base('TourDates').select({ fields: tourDateFields }).all()
      .catch(error => { throw new OpsAirtableReadError('TourDates', error); }),
  ]);

  const orders: OpsWebsiteOrder[] = orderRecords.map(record => ({
    orderId: String(record.get('OrderID') || ''),
    tourId: String(record.get('TourID') || ''),
    travelDate: String(record.get('TravelDate') || ''),
    departureTime: String(record.get('DepartureTime') || ''),
    // Keep the portal consistent with the existing checkout slot calculation.
    seatCount: countPassengerSeats(
      record.get('Adults'),
      record.get('Children'),
      record.get('Infants'),
    ),
    bookingStatus: String(record.get('booking_status') || ''),
    paymentStatus: String(record.get('payment_status') || ''),
  }));

  const tourDates: OpsWebsiteTourDate[] = dateRecords.map(record => {
    const tourId = String(record.get('tourId') || '');
    return {
      tourId,
      date: String(record.get('date') || ''),
      departureTime: String(record.get('departure_time') || ''),
      configuredCapacity: capTourDateCapacity(tourId, record.get('total_slots')),
    };
  });

  return { orders, tourDates, syncedAt: new Date().toISOString() };
}
