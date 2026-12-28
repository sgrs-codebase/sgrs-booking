import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCchdOptionDateSets } from '../lib/cchd-date-rules.ts';

test('No Lunch requires a Series date and both meal options conflict on the same retail date', () => {
  const result = buildCchdOptionDateSets(
    ['2027-02-28', '2027-03-02'],
    ['2027-02-28', '2027-03-01'],
    ['2027-02-28'],
  );

  assert.deepEqual(result.conflictDates, ['2027-02-28']);
  assert.deepEqual(result.withLunchDates, ['2027-03-02']);
  assert.deepEqual(result.noLunchDates, []);
});

test('non-overlapping No Lunch date is released only when Sales Series includes that date', () => {
  const result = buildCchdOptionDateSets(
    ['2027-02-28'],
    ['2027-03-01'],
    ['2027-03-01'],
  );

  assert.deepEqual(result.conflictDates, []);
  assert.deepEqual(result.withLunchDates, ['2027-02-28']);
  assert.deepEqual(result.noLunchDates, ['2027-03-01']);
});
