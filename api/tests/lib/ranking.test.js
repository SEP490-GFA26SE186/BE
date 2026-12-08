import test from 'node:test';
import assert from 'node:assert/strict';
import { compareBestSelling, salesOf } from '../../src/modules/market/lib/ranking.js';

const L = (id, o = {}) => ({ id, purchaseCount: 0, freeClaimCount: 0, ratingAvg: null, ratingCount: 0, publishedAt: '2026-11-01', ...o });
const order = (rows) => [...rows].sort(compareBestSelling).map((r) => r.id);

test('luot mua tinh ca nhan mien phi (khop so hien tren the)', () => {
  assert.equal(salesOf(L('a', { purchaseCount: 2, freeClaimCount: 5 })), 7);
  assert.deepEqual(order([L('paid', { purchaseCount: 3 }), L('free', { freeClaimCount: 10 })]), ['free', 'paid']);
});

test('bang luot mua -> diem danh gia cao hon truoc; chua co danh gia xep sau', () => {
  const rows = [
    L('none', { purchaseCount: 4 }),
    L('low', { purchaseCount: 4, ratingAvg: '3.50', ratingCount: 2 }),
    L('high', { purchaseCount: 4, ratingAvg: '4.80', ratingCount: 1 }),
  ];
  assert.deepEqual(order(rows), ['high', 'low', 'none']);
});

test('bang luot mua + diem -> nhieu luot danh gia hon; roi moi duyet hon', () => {
  const rows = [
    L('old', { purchaseCount: 1, ratingAvg: 5, ratingCount: 3, publishedAt: '2026-10-01' }),
    L('more', { purchaseCount: 1, ratingAvg: 5, ratingCount: 9, publishedAt: '2026-09-01' }),
    L('new', { purchaseCount: 1, ratingAvg: 5, ratingCount: 3, publishedAt: '2026-12-01' }),
  ];
  assert.deepEqual(order(rows), ['more', 'new', 'old']);
});

test('luot mua luon uu tien hon danh gia', () => {
  assert.deepEqual(order([L('rated', { purchaseCount: 1, ratingAvg: 5, ratingCount: 1 }), L('sold', { purchaseCount: 2 })]), ['sold', 'rated']);
});
