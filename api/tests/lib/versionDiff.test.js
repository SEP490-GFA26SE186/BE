import test from 'node:test';
import assert from 'node:assert/strict';
import { diffVersions } from '../../src/modules/publishing/lib/versionDiff.js';

const pages = (...texts) => texts.map((t, i) => ({ id: `p${i + 1}`, pageOrder: i + 1, contentText: t }));
const statuses = (d) => d.pages.map((p) => p.status);

test('giong het -> khong thay doi', () => {
  const d = diffVersions({ pages: pages('a', 'b') }, { pages: pages('a ', ' b') });
  assert.deepEqual(statuses(d), ['unchanged', 'unchanged']);
  assert.equal(d.summary.changed, false);
});

test('sua mot trang, them trang cuoi', () => {
  const d = diffVersions({ pages: pages('a', 'b', 'c') }, { pages: pages('a', 'B moi', 'c', 'd') });
  assert.deepEqual(statuses(d), ['unchanged', 'edited', 'unchanged', 'added']);
  assert.equal(d.pages[1].previousText, 'b');
  assert.deepEqual(d.summary, { edited: 1, added: 1, removed: 0, unchanged: 2, changed: true });
});

test('xoa trang giua -> removed dung cho, trang sau van giu nguyen', () => {
  const d = diffVersions({ pages: pages('a', 'b', 'c') }, { pages: pages('a', 'c') });
  assert.deepEqual(statuses(d), ['unchanged', 'removed', 'unchanged']);
  assert.equal(d.pages[1].previousPageOrder, 2);
  assert.equal(d.pages[1].pageId, null);
});

test('chen trang giua -> added, khong tinh trang sau la da sua', () => {
  const d = diffVersions({ pages: pages('a', 'b') }, { pages: pages('a', 'x', 'b') });
  assert.deepEqual(statuses(d), ['unchanged', 'added', 'unchanged']);
});

test('chu giu nguyen nhung diem dung sau trang doi -> edited + checkpointChanged', () => {
  const prev = { pages: pages('a'), checkpoints: [{ afterPageId: 'p1', type: 'choice', question: 'Con lam gi?', options: [] }] };
  const next = { pages: pages('a'), checkpoints: [{ afterPageId: 'p1', type: 'choice', question: 'Neu la Su, con lam gi?', options: [] }] };
  const d = diffVersions(prev, next);
  assert.equal(d.pages[0].status, 'edited');
  assert.equal(d.pages[0].checkpointChanged, true);
});
