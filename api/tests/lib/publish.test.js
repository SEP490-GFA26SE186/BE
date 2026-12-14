import test from 'node:test';
import assert from 'node:assert/strict';
import { claimedByOther, resolveAliases, reviewProgress, validPriceVnd } from '../../src/modules/publishing/lib/publish.js';

const chars = [{ token: '{NV1}', name: 'Bin' }, { token: '{NV2}', name: 'Bà' }];

test('resolveAliases: doi ten tuy chon; bo trong / khong gui -> giu ten nhan vat goc (ke ca ten that)', () => {
  const { names, errors } = resolveAliases(chars, [{ token: '{NV1}', aliasName: ' Bống ' }, { token: '{NV2}', aliasName: '  ' }]);
  assert.deepEqual(errors, []);
  assert.deepEqual([...names], [['{NV1}', 'Bống'], ['{NV2}', 'Bà']]);
  assert.deepEqual([...resolveAliases(chars, []).names.values()], ['Bin', 'Bà']);
  assert.deepEqual(resolveAliases(chars, [{ token: '{NV1}', aliasName: 'Bin' }]).errors, [], 'giu ten that duoc');
});

test('resolveAliases: trung ten (khong phan biet hoa thuong), token la, khong co ten -> loi', () => {
  const dup = resolveAliases(chars, [{ token: '{NV2}', aliasName: 'bin' }]);
  assert.deepEqual(dup.errors.map((e) => e.path), ['aliases.{NV2}']);
  const odd = resolveAliases([{ token: '{NV1}', name: null }], [{ token: '{NV9}', aliasName: 'X' }]);
  assert.deepEqual(odd.errors.map((e) => e.path).sort(), ['aliases.{NV1}', 'aliases.{NV9}']);
});

test('reviewProgress: chi duyet khi xem du trang', () => {
  assert.deepEqual(reviewProgress(['a', 'b'], ['a']), { pagesTotal: 2, pagesViewed: 1, canApprove: false });
  assert.equal(reviewProgress(['a'], ['a', 'x']).canApprove, true);
  // id da xem khong thuoc truyen nay -> khong tinh, chua duoc duyet
  assert.deepEqual(reviewProgress(['a', 'b'], ['x', 'y']), { pagesTotal: 2, pagesViewed: 0, canApprove: false });
});

test('validPriceVnd: 0 (mien phi) hoac 5.000-500.000, boi 1.000, so nguyen', () => {
  for (const v of [0, 5000, 19000, 499000, 500000]) assert.equal(validPriceVnd(v), true, String(v));
  for (const v of [-1000, 1000, 4000, 5500, 501000, 19000.5, '19000', null, undefined, NaN]) assert.equal(validPriceVnd(v), false, String(v));
});

test('claimedByOther: chi khi nguoi khac giu va con han', () => {
  const now = new Date('2026-10-18T10:00:00Z');
  const later = new Date('2026-10-18T10:10:00Z');
  assert.equal(claimedByOther({ moderatorId: 'm2', claimExpiresAt: later }, 'm1', now), true);
  assert.equal(claimedByOther({ moderatorId: 'm1', claimExpiresAt: later }, 'm1', now), false);
  assert.equal(claimedByOther({ moderatorId: 'm2', claimExpiresAt: new Date('2026-10-18T09:00:00Z') }, 'm1', now), false);
});
