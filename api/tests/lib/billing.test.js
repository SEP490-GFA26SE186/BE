import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPlan, newOrderCode, payosDescription } from '../../src/modules/billing/lib/billing.js';

test('payOS: orderCode so nguyen an toan; noi dung <= 9 ky tu (tai khoan khong lien ket payOS)', () => {
  const code = newOrderCode(1792233434123, 0.5);
  assert.ok(Number.isSafeInteger(code) && code > 0);
  assert.equal(payosDescription(code).length, 9);
  assert.match(payosDescription(code), /^SW\d{7}$/);
});

test('formatPlan: FREE la tang hang thang, goi khac la goi credit mua mot lan', () => {
  assert.deepEqual(formatPlan({ id: 'f', code: 'FREE', name: 'Gói Miễn phí', priceVnd: 0n, credits: 3 }), {
    id: 'f', code: 'FREE', name: 'Gói Miễn phí', kind: 'free', priceVnd: 0, credits: 3,
  });
  assert.equal(formatPlan({ id: 'p', code: 'CREDIT_60', name: 'Gói 60 credit', priceVnd: 119000n, credits: 60 }).kind, 'pack');
});
