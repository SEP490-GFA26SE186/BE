import test from 'node:test';
import assert from 'node:assert/strict';

const { pageDrift } = await import('../../src/modules/stories/lib/drift.js');
const { wordSimilarity } = await import('../../src/modules/stories/lib/renameGuard.js');

const ORIG = '{NV2} cầm lấy chiếc xe cứu hỏa. {NV1} đứng im, hai tay nắm chặt, mặt đỏ bừng lên.';
const OFF = '{NV1} ngồi trước máy tính và học lập trình một trò chơi bắn súng thật hay.';

test('wordSimilarity: giong het 1, khac han gan 0, base rong 1', () => {
  assert.equal(wordSimilarity(ORIG, ORIG), 1);
  assert.ok(wordSimilarity(ORIG, OFF) < 0.3);
  assert.equal(wordSimilarity('', OFF), 1);
});

test('pageDrift: chi trang ngay truoc diem dung', () => {
  assert.equal(pageDrift({ aiOriginalText: ORIG, contentText: OFF }, false), false);
  assert.equal(pageDrift({ aiOriginalText: ORIG, contentText: OFF }, true), true);
});

test('pageDrift: sua nhe so voi ban goc -> khong nhac', () => {
  const light = '{NV2} giành lấy chiếc xe cứu hỏa. {NV1} đứng im, hai tay nắm chặt, mặt đỏ bừng.';
  assert.equal(pageDrift({ aiOriginalText: ORIG, contentText: light }, true), false);
});

test('pageDrift: khac ban goc nhung giong chu AI de xuat -> khong nhac', () => {
  const rewrite = '{NV2} hỏi mượn chiếc xe. {NV1} lắc đầu, ôm xe vào lòng, má phồng lên.';
  assert.equal(pageDrift({ aiOriginalText: ORIG, aiRewriteText: rewrite, contentText: rewrite }, true), false);
});

test('pageDrift: khong co ban AI goc hoac chua co chu -> false', () => {
  assert.equal(pageDrift({ aiOriginalText: null, contentText: OFF }, true), false);
  assert.equal(pageDrift({ aiOriginalText: ORIG, contentText: null }, true), false);
});
