export interface CchdOptionDateSets {
  withLunchDates: string[];
  noLunchDates: string[];
  conflictDates: string[];
}

/** Resolve the one-retail-meal-option-per-date rule for both public products. */
export function buildCchdOptionDateSets(
  withLunchDates: string[],
  configuredNoLunchDates: string[],
  eligibleSeriesDates: string[],
): CchdOptionDateSets {
  const withLunch = new Set(withLunchDates);
  const seriesDates = new Set(eligibleSeriesDates);
  const gatedNoLunch = new Set(configuredNoLunchDates.filter(date => seriesDates.has(date)));
  const conflictDates = [...gatedNoLunch].filter(date => withLunch.has(date)).sort();
  const conflicts = new Set(conflictDates);
  return {
    withLunchDates: [...withLunch].filter(date => !conflicts.has(date)).sort(),
    noLunchDates: [...gatedNoLunch].filter(date => !conflicts.has(date)).sort(),
    conflictDates,
  };
}
