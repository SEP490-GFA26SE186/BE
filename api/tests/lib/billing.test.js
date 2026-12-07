import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPlan, newOrderCode, payosDescription } from '../../src/modules/billing/lib/billing.js';

test('payOS: orderCode so nguyen an toan; noi dung <= 9 ky tu (tai khoan khong lien ket payOS)', () => {
  const code = newOrderCode(1792233434123, 0.5);
  assert.ok(Number.isSafeInteger(code) && code > 0);
  assert.equal(payosDescription(code).length, 9);
  assert.match(payosDescription(code), /^SW\d{7}$/);
});

test('payosDescription: orderCode dai -> "SW" + 7 so cuoi; dung 7 so (bien) -> giu nguyen; ngan -> khong dem them', () => {
  assert.equal(payosDescription(1792233434123), 'SW3434123');
  assert.equal(payosDescription(1234567), 'SW1234567');
  assert.equal(payosDescription(123), 'SW123');
});
