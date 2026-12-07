import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createUser, startServer } from './_fixtures.js';

// POST /admin/scheduler/run — chay tay mot luot cron (dong don qua han, mo khoa doanh thu, kiem tra ngau nhien).
const skip = !hasTestDb;
let api;
let admin;
let parent;

before(async () => {
  if (skip) return;
  api = await startServer();
  admin = await createUser({ role: 'admin' });
  parent = await createParent();
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

const run = (token, body) => api.request('POST', '/admin/scheduler/run', { token, body });

test('chi Admin chay duoc', { skip }, async () => {
  const res = await run(parent.token, {});
  assert.equal(res.status, 403);
});

test('dong don cho thanh toan da qua han, ghi nhat ky scheduler.run', { skip }, async () => {
  const buyer = await createParent();
  const expired = await prisma.order.create({
    data: { buyerId: buyer.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()) * 1000n + 7n, expiresAt: new Date(Date.now() - 60_000) },
  });
  const fresh = await prisma.order.create({
    data: { buyerId: buyer.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()) * 1000n + 8n, expiresAt: new Date(Date.now() + 15 * 60_000) },
  });

  const res = await run(admin.token);
  assert.equal(res.status, 200);
  const d = res.body.data;
  assert.ok(d.ordersExpired >= 1);
  assert.equal(typeof d.earningsReleased, 'number');
  assert.equal(typeof d.auditsCreated, 'number');
  assert.equal(d.auditForced, false);

  assert.equal((await prisma.order.findUnique({ where: { id: expired.id } })).status, 'expired');
  assert.equal((await prisma.order.findUnique({ where: { id: fresh.id } })).status, 'pending');
  const log = await prisma.adminAuditLog.findFirst({ where: { actorId: admin.user.id, action: 'scheduler.run' }, orderBy: { id: 'desc' } });
  assert.ok(log);
  assert.equal(log.afterState.auditForced, false);

  // Chay lai: don da dong khong bi dong lan nua (idempotent nhu cron).
  const again = await run(admin.token, { forceAudit: true });
  assert.equal(again.status, 200);
  assert.equal(again.body.data.auditForced, true);
  assert.equal((await prisma.order.findUnique({ where: { id: fresh.id } })).status, 'pending');
});

test('forceAudit sai kieu -> 400', { skip }, async () => {
  const res = await run(admin.token, { forceAudit: 'yes' });
  assert.equal(res.status, 400);
});

test('tua thoi gian: chua bat SCHEDULER_TIME_TRAVEL -> 403; advanceDays ngoai 0..30 -> 400', { skip }, async () => {
  delete process.env.SCHEDULER_TIME_TRAVEL;
  assert.equal((await api.request('GET', '/admin/scheduler', { token: admin.token })).body.data.timeTravelEnabled, false);
  assert.equal((await run(admin.token, { advanceDays: 3 })).status, 403);
  assert.equal((await run(admin.token, { advanceDays: 0 })).status, 200);
  assert.equal((await run(admin.token, { advanceDays: 31 })).status, 400);
  assert.equal((await run(admin.token, { advanceDays: 1.5 })).status, 400);
});

test('tua thoi gian: mo khoa doanh thu den han trong N ngay, khoan xa hon van giu', { skip }, async () => {
  const earnings = await import('../../src/modules/wallets/earningLedger.js');
  const seller = await createParent();
  const day = 86_400_000;
  await prisma.$transaction(async (tx) => {
    await earnings.recordEarning(tx, { sellerId: seller.user.id, amount: 12000n, orderItemId: crypto.randomUUID(), availableAt: new Date(Date.now() + 2 * day) });
    await earnings.recordEarning(tx, { sellerId: seller.user.id, amount: 5000n, orderItemId: crypto.randomUUID(), availableAt: new Date(Date.now() + 10 * day) });
  });
  const wallet = () => prisma.wallet.findUnique({ where: { userId: seller.user.id } });

  process.env.SCHEDULER_TIME_TRAVEL = 'true';
  try {
    assert.equal((await api.request('GET', '/admin/scheduler', { token: admin.token })).body.data.timeTravelEnabled, true);
    await run(admin.token, {});
    let w = await wallet();
    assert.deepEqual([w.earningPendingVnd, w.earningAvailableVnd], [17000n, 0n], 'gio that: chua den han');

    const res = await run(admin.token, { advanceDays: 3 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.advanceDays, 3);
    assert.ok(new Date(res.body.data.simulatedNow) - new Date(res.body.data.ranAt) === 3 * day);
    assert.ok(res.body.data.earningsReleased >= 1);
    w = await wallet();
    assert.deepEqual([w.earningPendingVnd, w.earningAvailableVnd], [5000n, 12000n]);

    // Chay lai cung N ngay: khong mo trung.
    await run(admin.token, { advanceDays: 3 });
    w = await wallet();
    assert.deepEqual([w.earningPendingVnd, w.earningAvailableVnd], [5000n, 12000n]);
  } finally {
    delete process.env.SCHEDULER_TIME_TRAVEL;
  }
});
