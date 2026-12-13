import test from 'node:test';
import assert from 'node:assert/strict';

const { findRenamedCharacters, tokenAppears } = await import(
  '../../src/modules/stories/lib/renameGuard.js'
);

const OLD = '{NV1} chạy ra sân chơi. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"';

test('doi ten nhan vat chinh thanh ten la -> bi bat (ca dau cau)', () => {
  const next = 'Tí chạy ra sân chơi. {NV2} gọi với theo: "Tí ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV1}', replacement: 'Tí' }]);
});

test('doi ten o mot cho, cho khac giu nguyen -> van bi bat', () => {
  const next = 'Tí chạy ra sân chơi. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV1}', replacement: 'Tí' }]);
});

test('ten hai chu giua cau', () => {
  const next = 'Sáng nay Minh Anh chạy ra sân chơi. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV1}', replacement: 'Minh Anh' }]);
});

test('doi vai: nhan vat chinh thanh nhan vat phu', () => {
  const next = '{NV2} chạy ra sân chơi. {NV2} gọi với theo: "{NV2} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV1}', replacement: '{NV2}' }]);
});

test('doi ten nhan vat phu cung bi bat', () => {
  const next = '{NV1} chạy ra sân chơi. Cô Hoa gọi với theo: "{NV1} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV2}', replacement: 'Hoa' }]);
});

test('ten viet thuong thay dung cho token -> bi bat', () => {
  const next = 'tí chạy ra sân chơi. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), [{ token: '{NV1}', replacement: 'tí' }]);
  assert.deepEqual(findRenamedCharacters('Mẹ ôm {NV1} vào lòng.', 'Mẹ ôm cu tí vào lòng.'), [
    { token: '{NV1}', replacement: 'tí' },
  ]);
});

test('thay token bang cum chi nguoi viet thuong -> cho phep', () => {
  for (const [old, next] of [
    ['Mẹ ôm {NV1} vào lòng.', 'Mẹ ôm con vào lòng.'],
    ['{NV1} vui lắm.', 'Cả nhà vui lắm.'],
    ['Rồi {NV1} cười.', 'Rồi mọi người cười.'],
    ['Rồi {NV1} cười.', 'Rồi cậu bé cười.'],
    ['Rồi {NV1} cười.', 'Rồi hai đứa cười.'],
  ]) {
    assert.deepEqual(findRenamedCharacters(old, next), [], next);
  }
});

test('thay ten bang xung ho / cau moi khong co ten -> cho phep', () => {
  for (const next of [
    'Bé chạy ra sân chơi. {NV2} gọi với theo: "Con ơi, cẩn thận nhé!"',
    'Hôm nay bé chạy ra sân chơi. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"',
    '{NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"',
  ]) {
    assert.deepEqual(findRenamedCharacters(OLD, next), [], next);
  }
});

test('them nguoi moi ma khong thay ai -> cho phep', () => {
  const next = '{NV1} chạy ra sân chơi cùng bạn Nam. {NV2} gọi với theo: "{NV1} ơi, cẩn thận nhé!"';
  assert.deepEqual(findRenamedCharacters(OLD, next), []);
});

test('dao cho hai nhan vat -> cho phep', () => {
  assert.deepEqual(findRenamedCharacters('{NV1} và {NV2} đi học.', '{NV2} và {NV1} đi học.'), []);
});

test('chu cu / moi trong -> khong xet', () => {
  assert.deepEqual(findRenamedCharacters(null, 'Tí chạy.'), []);
  assert.deepEqual(findRenamedCharacters('{NV1} chạy.', ''), []);
});

test('tokenAppears', () => {
  assert.equal(tokenAppears(['a', null, 'x {NV1} y'], '{NV1}'), true);
  assert.equal(tokenAppears(['{NV10}'], '{NV1}'), false);
});
