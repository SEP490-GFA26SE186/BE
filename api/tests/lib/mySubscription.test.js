import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMySubscription } from '../../src/modules/plans/lib/mySubscription.js';
import { accessFor, parseLimits } from '../../src/modules/plans/lib/access.js';

const limits = parseLimits([]);
const usage = { childrenCount: 1, charactersCount: 2 };

test('tai khoan Gia dinh: hang + gioi han + so du credit', () => {
  const unlocked = new Date('2026-12-01T00:00:00Z');
  assert.deepEqual(formatMySubscription({ access: accessFor(unlocked, limits), creditBalance: 45n, usage }), {
    tier: 'family',
    familyUnlockedAt: unlocked,
    creditBalance: 45,
    limits: { maxChildren: 3, maxCharacters: 20, canSell: true },
    usage,
  });
});

test('tai khoan Mien phi chua co vi -> credit 0, gioi han Mien phi', () => {
  const out = formatMySubscription({ access: accessFor(null, limits), creditBalance: null, usage });
  assert.equal(out.tier, 'free');
  assert.equal(out.creditBalance, 0);
  assert.deepEqual(out.limits, { maxChildren: 1, maxCharacters: 5, canSell: false });
  assert.equal('freeMonthly' in out, false);
});
