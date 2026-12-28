import 'server-only';
import { getOpenTourDates } from '@/lib/airtable';
import { getCchdNoLunchGateDecision } from '@/lib/cchd-no-lunch-gate';
import { buildCchdOptionDateSets, type CchdOptionDateSets } from '@/lib/cchd-date-rules';

export { buildCchdOptionDateSets } from '@/lib/cchd-date-rules';

export async function getCchdOptionDateSets(): Promise<CchdOptionDateSets> {
  const [withLunch, noLunch, gate] = await Promise.all([
    getOpenTourDates('cu-chi-binh-duong-half-wl'),
    getOpenTourDates('cu-chi-binh-duong-half-nl'),
    getCchdNoLunchGateDecision(),
  ]);
  return buildCchdOptionDateSets(
    withLunch.map(row => row.date),
    noLunch.map(row => row.date),
    gate.enabled ? gate.eligibleDates : [],
  );
}

export async function isCchdOptionDateOpen(tourId: string, date: string): Promise<boolean> {
  const dateSets = await getCchdOptionDateSets();
  if (tourId === 'cu-chi-binh-duong-half-wl') return dateSets.withLunchDates.includes(date);
  if (tourId === 'cu-chi-binh-duong-half-nl') return dateSets.noLunchDates.includes(date);
  return true;
}
