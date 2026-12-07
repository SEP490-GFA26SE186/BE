import test from 'node:test';
import assert from 'node:assert/strict';
import { accessFor, parseLimits } from '../../src/modules/plans/lib/access.js';

test('parseLimits: thieu khoa -> mac dinh registry (Mien phi 1 be / 5 nhan vat, Gia dinh 3 / 20)', () => {
  assert.deepEqual(parseLimits([]), { freeMaxChildren: 1, freeMaxCharacters: 5, familyMaxChildren: 3, familyMaxCharacters: 20 });
});

test('parseLimits: doc gia tri Admin; gia tri sai (0, am, khong nguyen) -> mac dinh', () => {
  const out = parseLimits([
    { key: 'limits.family_max_children', value: 5 },
    { key: 'limits.free_max_children', value: 0 },
    { key: 'limits.free_max_characters', value: 2.5 },
  ]);
  assert.equal(out.familyMaxChildren, 5);
  assert.equal(out.freeMaxChildren, 1);
  assert.equal(out.freeMaxCharacters, 5);
});

test('accessFor: chua mua goi -> Mien phi, khong ban; da mua -> Gia dinh vinh vien, duoc ban', () => {
  const limits = parseLimits([]);
  assert.deepEqual(accessFor(null, limits), { tier: 'free', familyUnlockedAt: null, maxChildren: 1, maxCharacters: 5, canSell: false });
  const at = new Date('2026-12-07T00:00:00Z');
  assert.deepEqual(accessFor(at, limits), { tier: 'family', familyUnlockedAt: at, maxChildren: 3, maxCharacters: 20, canSell: true });
});
