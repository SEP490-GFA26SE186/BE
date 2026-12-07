import test from 'node:test';
import assert from 'node:assert/strict';
import { portraitFailureOf } from '../../src/modules/characters/lib/portraitFailure.js';

test('portraitFailureOf: failed + lenh gan nhat bi bo loc chan -> blocked', () => {
  assert.equal(portraitFailureOf({ portraitStatus: 'failed', aiRequests: [{ status: 'blocked' }] }), 'blocked');
});

test('portraitFailureOf: failed + loi ky thuat -> error', () => {
  assert.equal(portraitFailureOf({ portraitStatus: 'failed', aiRequests: [{ status: 'failed' }] }), 'error');
});

test('portraitFailureOf: failed nhung khong con lenh ve nao (bien) -> error', () => {
  assert.equal(portraitFailureOf({ portraitStatus: 'failed', aiRequests: [] }), 'error');
  assert.equal(portraitFailureOf({ portraitStatus: 'failed' }), 'error');
});

test('portraitFailureOf: chan dung khong failed (ready / pending / none) -> null', () => {
  for (const portraitStatus of ['ready', 'pending', 'none', undefined]) {
    assert.equal(portraitFailureOf({ portraitStatus, aiRequests: [{ status: 'blocked' }] }), null, String(portraitStatus));
  }
});
