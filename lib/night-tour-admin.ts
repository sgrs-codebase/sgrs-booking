import 'server-only';
import Airtable from 'airtable';
import { NIGHT_TOUR_ID } from '@/lib/night-tour';
import { getNightTourQ1Schedule2027, NIGHT_TOUR_DAILY_CAPACITY } from '@/lib/night-tour-schedule';

export interface NightTourSeedResult {
  requested: number;
  created: number;
  updated: number;
  unchanged: number;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function dateKey(value: unknown): string {
  return String(value || '').split('T')[0];
}

/** Idempotently ensures only the fixed SGRN Q1 2027 schedule. */
export async function ensureNightTourQ1Schedule2027(): Promise<NightTourSeedResult> {
  const base = new Airtable({ apiKey: requiredEnv('AIRTABLE_API_KEY') }).base(requiredEnv('AIRTABLE_BASE_ID'));
  const desired = getNightTourQ1Schedule2027();
  const existing = await base('TourDates').select({
    fields: ['tourId', 'date', 'departure_time', 'date_type', 'total_slots'],
    filterByFormula: `AND({tourId} = '${NIGHT_TOUR_ID}', DATETIME_FORMAT({date}, 'YYYY-MM-DD') >= '2027-01-01', DATETIME_FORMAT({date}, 'YYYY-MM-DD') <= '2027-03-31')`,
  }).all();

  const matches = new Map<string, typeof existing>();
  for (const record of existing) {
    const key = `${dateKey(record.get('date'))}|${String(record.get('departure_time') || '')}`;
    matches.set(key, [...(matches.get(key) || []), record]);
  }

  const toCreate: Array<{ fields: Record<string, string | number> }> = [];
  const toUpdate: Array<{ id: string; fields: Record<string, string | number> }> = [];
  let unchanged = 0;

  for (const target of desired) {
    const key = `${target.date}|${target.departure_time}`;
    const current = matches.get(key) || [];
    if (current.length > 1) {
      throw new Error(`Duplicate SGRN TourDates found for ${target.date} at ${target.departure_time}`);
    }
    const fields = {
      tourId: target.tourId,
      date: target.date,
      departure_time: target.departure_time,
      date_type: target.date_type,
      total_slots: target.total_slots,
    };
    if (current.length === 0) {
      toCreate.push({ fields });
      continue;
    }
    const record = current[0];
    const isReady = String(record.get('date_type') || '') === 'pre-set'
      && Number(record.get('total_slots')) === NIGHT_TOUR_DAILY_CAPACITY
      && String(record.get('departure_time') || '') === target.departure_time;
    if (isReady) unchanged += 1;
    else toUpdate.push({ id: record.id, fields });
  }

  for (let start = 0; start < toUpdate.length; start += 10) {
    await base('TourDates').update(toUpdate.slice(start, start + 10));
  }
  for (let start = 0; start < toCreate.length; start += 10) {
    await base('TourDates').create(toCreate.slice(start, start + 10));
  }

  return { requested: desired.length, created: toCreate.length, updated: toUpdate.length, unchanged };
}
