import test from 'node:test';
import assert from 'node:assert/strict';
import requireVerifiedEmail from '../src/middlewares/verifiedEmail.middleware.js';

const run = (user) => {
  let out = 'not-called';
  requireVerifiedEmail({ user }, {}, (err) => { out = err; });
  return out;
};

test('cho qua khi email da xac thuc', () => {
  assert.equal(run({ id: 'u1', emailVerifiedAt: new Date() }), undefined);
});

test('403 khi email chua xac thuc', () => {
  const err = run({ id: 'u1', emailVerifiedAt: null });
  assert.equal(err.statusCode, 403);
  assert.match(err.message, /xác thực email/);
});

test('401 khi chua dang nhap', () => {
  assert.equal(run(undefined).statusCode, 401);
});
