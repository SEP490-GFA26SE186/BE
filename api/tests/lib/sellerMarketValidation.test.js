import test from 'node:test';
import assert from 'node:assert/strict';

const publishing = (await import('../../src/modules/publishing/publishing.validation.js')).default;
const market = (await import('../../src/modules/market/market.validation.js')).default;

const apply = (body) => publishing.applySeller.safeParse({ body });
const list = (query) => market.list.safeParse({ query });

test('applySeller: biet danh hop le, bio / expertise tuy chon -> hop le, cat khoang trang', () => {
  const r = apply({ displayName: '  Mẹ Lan  ', bio: 'Mẹ hai bé', expertise: 'Giáo viên mầm non' });
  assert.equal(r.success, true);
  assert.equal(r.data.body.displayName, 'Mẹ Lan');
});

test('applySeller: biet danh dung 2 ky tu va 100 ky tu (bien) -> hop le', () => {
  assert.equal(apply({ displayName: 'Lu' }).success, true);
  assert.equal(apply({ displayName: 'a'.repeat(100) }).success, true);
});

test('applySeller: biet danh 1 ky tu, chi khoang trang, 101 ky tu, thieu -> loi', () => {
  for (const displayName of ['L', '   ', 'a'.repeat(101), undefined]) {
    assert.equal(apply({ displayName }).success, false, JSON.stringify(displayName));
  }
  assert.equal(apply({ displayName: 'Mẹ Lan', bio: 'x'.repeat(2001) }).success, false, 'bio > 2000 ky tu');
});

test('market list: query rong -> gia tri mac dinh (all, best_selling, trang 1, 8 truyen)', () => {
  const r = list({});
  assert.equal(r.success, true);
  assert.deepEqual(
    [r.data.query.competency, r.data.query.age, r.data.query.narration, r.data.query.sort, r.data.query.page, r.data.query.limit],
    ['all', 'all', 'all', 'best_selling', 1, 8],
  );
});

test('market list: bien priceMin = priceMax, gia 0, limit 1 va 50 -> hop le; chuoi so duoc ep kieu', () => {
  assert.equal(list({ priceMin: '10000', priceMax: '10000' }).success, true);
  assert.equal(list({ priceMin: '0', priceMax: '0' }).success, true);
  assert.equal(list({ limit: '1' }).success, true);
  const r = list({ limit: '50', page: '2' });
  assert.deepEqual([r.data.query.limit, r.data.query.page], [50, 2]);
});

test('market list: priceMin > priceMax, gia am, limit 0 / 51, nang luc / sap xep la -> loi', () => {
  const bad = [
    { priceMin: '20000', priceMax: '10000' },
    { priceMin: '-1' },
    { limit: '0' },
    { limit: '51' },
    { competency: 'empathy' },
    { sort: 'cheapest' },
    { age: 'abc' },
  ];
  for (const q of bad) assert.equal(list(q).success, false, JSON.stringify(q));
  const r = list({ priceMin: '20000', priceMax: '10000' });
  assert.deepEqual(r.error.issues[0].path, ['query', 'priceMax']);
});
