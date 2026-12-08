import test from 'node:test';
import assert from 'node:assert/strict';
import { publicationOf } from '../../src/modules/stories/lib/publication.js';

const d = (s) => new Date(s);

test('chua dang ban -> private, khong co ngay', () => {
  assert.deepEqual(publicationOf([]), { state: 'private', publishedAt: null });
  assert.deepEqual(publicationOf([null]), { state: 'private', publishedAt: null });
});

test('dang ban -> public; ngay = lan duyet dau tien (ke ca ban cu da archived)', () => {
  const p = publicationOf([
    { status: 'archived', publishedAt: d('2026-11-02T03:00:00Z') },
    { status: 'published', publishedAt: d('2026-12-01T03:00:00Z') },
    { status: 'submitted', publishedAt: null },
  ]);
  assert.equal(p.state, 'public');
  assert.equal(p.publishedAt.toISOString(), '2026-11-02T03:00:00.000Z');
});

test('thu tu uu tien: suspended > pending > private', () => {
  assert.equal(publicationOf([{ status: 'suspended', publishedAt: d('2026-11-01') }, { status: 'in_review' }]).state, 'suspended');
  assert.equal(publicationOf([{ status: 'changes_requested' }, { status: 'rejected' }]).state, 'pending');
  assert.equal(publicationOf([{ status: 'rejected' }]).state, 'private');
  // Da tung duoc duyet roi bi go han -> van ghi ngay xuat ban dau tien.
  assert.equal(publicationOf([{ status: 'archived', publishedAt: d('2026-10-30') }]).publishedAt.toISOString(), '2026-10-30T00:00:00.000Z');
});

test('publicationWhere: moi trang thai loai tru trang thai uu tien hon', async () => {
  const { publicationWhere } = await import('../../src/modules/stories/lib/publication.js');
  const pub = publicationWhere('public');
  assert.deepEqual(pub.copies.some.listing.status.in, ['published']);
  assert.equal(pub.copies.some.kind, 'published');
  assert.equal(publicationWhere('suspended').AND.length, 2);
  assert.deepEqual(publicationWhere('pending').AND[0].copies.some.listing.status.in, ['submitted', 'in_review', 'changes_requested']);
  assert.equal(publicationWhere('private').AND.length, 3);
  assert.ok(publicationWhere('private').AND.every((c) => c.NOT));
  assert.deepEqual(publicationWhere(undefined), {});
});
