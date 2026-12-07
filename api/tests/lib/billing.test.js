import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, cycleAction, monthsBetween, newOrderCode, newPeriod, payosDescription } from '../../src/modules/billing/lib/billing.js';

const d = (s) => new Date(s);
const month = { code: 'FAMILY_MONTH', durationMonths: 1 };
const year = { code: 'FAMILY_YEAR', durationMonths: 12 };
const free = { code: 'FREE', durationMonths: 1 };

test('addMonths: giu ngay, cuoi thang khong nhay sang thang sau', () => {
  assert.equal(addMonths(d('2026-01-31T10:00:00Z'), 1).toISOString(), '2026-02-28T10:00:00.000Z');
  assert.equal(addMonths(d('2028-01-31T10:00:00Z'), 1).toISOString(), '2028-02-29T10:00:00.000Z');
  assert.equal(addMonths(d('2026-10-18T00:00:00Z'), 12).toISOString(), '2027-10-18T00:00:00.000Z');
});

test('newPeriod: goi thang cap credit 1 lan; goi nam cap lai moi thang', () => {
  const now = d('2026-10-18T00:00:00Z');
  const m = newPeriod(month, now);
  assert.equal(m.periodEnd.toISOString(), '2026-11-18T00:00:00.000Z');
  assert.equal(m.nextCreditGrantAt.toISOString(), m.periodEnd.toISOString());
  const y = newPeriod(year, now);
  assert.equal(y.periodEnd.toISOString(), '2027-10-18T00:00:00.000Z');
  assert.equal(y.nextCreditGrantAt.toISOString(), '2026-11-18T00:00:00.000Z');
});

test('cycleAction: chua toi han -> none; goi nam giua ky -> grant thang tiep; het ky -> expire / renew_free', () => {
  const start = d('2026-10-18T00:00:00Z');
  const ySub = { status: 'active', ...newPeriod(year, start) };
  assert.equal(cycleAction(ySub, year, d('2026-11-01T00:00:00Z')).action, 'none');
  const g = cycleAction(ySub, year, d('2026-11-18T00:00:01Z'));
  assert.equal(g.action, 'grant');
  assert.equal(g.monthIndex, 1);
  assert.equal(g.nextCreditGrantAt.toISOString(), '2026-12-18T00:00:00.000Z');

  const mSub = { status: 'active', ...newPeriod(month, start) };
  assert.equal(cycleAction(mSub, month, d('2026-11-18T00:00:01Z')).action, 'expire');
  const fSub = { status: 'active', ...newPeriod(free, start) };
  assert.equal(cycleAction(fSub, free, d('2026-11-18T00:00:01Z')).action, 'renew_free');
  assert.equal(cycleAction({ ...mSub, status: 'expired' }, month, d('2027-01-01')).action, 'none');
});

test('monthsBetween: so thang tron', () => {
  assert.equal(monthsBetween(d('2026-10-18'), d('2026-11-18')), 1);
  assert.equal(monthsBetween(d('2026-10-18'), d('2026-11-17')), 0);
  assert.equal(monthsBetween(d('2026-10-18'), d('2027-10-18')), 12);
});

test('monthsBetween: moc cuoi thang (addMonths kep ngay) van la tron thang', () => {
  assert.equal(monthsBetween(d('2026-10-31T13:00:00Z'), d('2026-11-30T13:00:00Z')), 1);
  assert.equal(monthsBetween(d('2026-01-31T13:00:00Z'), d('2026-02-28T13:00:00Z')), 1);
  assert.equal(monthsBetween(d('2028-01-31T13:00:00Z'), d('2028-02-29T13:00:00Z')), 1);
  assert.equal(monthsBetween(d('2028-01-31T13:00:00Z'), d('2028-02-28T13:00:00Z')), 0, 'nam nhuan: 28/02 chua du thang');
  assert.equal(monthsBetween(d('2026-10-31T13:00:00Z'), d('2026-12-31T13:00:00Z')), 2);
  assert.equal(monthsBetween(d('2026-10-31T13:00:00Z'), d('2026-12-30T13:00:00Z')), 1);
});

test('cycleAction: goi nam mua ngay 31 -> moi thang mot lan cap, chi so thang khong trung, moc khong troi', () => {
  const start = d('2026-10-31T13:00:00Z');
  let sub = { status: 'active', ...newPeriod(year, start) };
  const grants = [];
  for (let i = 0; i < 11; i += 1) {
    const step = cycleAction(sub, year, sub.nextCreditGrantAt);
    assert.equal(step.action, 'grant');
    grants.push([step.monthIndex, sub.nextCreditGrantAt.toISOString().slice(0, 10)]);
    sub = { ...sub, nextCreditGrantAt: step.nextCreditGrantAt };
  }
  assert.deepEqual(grants.slice(0, 5), [[1, '2026-11-30'], [2, '2026-12-31'], [3, '2027-01-31'], [4, '2027-02-28'], [5, '2027-03-31']]);
  assert.deepEqual(grants.map(([m]) => m), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(sub.nextCreditGrantAt.toISOString(), sub.periodEnd.toISOString(), 'thang 12 -> het ky');
  assert.equal(cycleAction(sub, year, sub.periodEnd).action, 'expire');
});

test('cycleAction: moc da troi tu ban cu (30/12 thay vi 31/12) -> tu ve dung moc, khong lui', () => {
  const sub = { status: 'active', ...newPeriod(year, d('2026-10-31T13:00:00Z')), nextCreditGrantAt: d('2026-12-30T13:00:00Z') };
  const step = cycleAction(sub, year, sub.nextCreditGrantAt);
  assert.equal(step.monthIndex, 1);
  assert.equal(step.nextCreditGrantAt.toISOString(), '2026-12-31T13:00:00.000Z');
});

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
