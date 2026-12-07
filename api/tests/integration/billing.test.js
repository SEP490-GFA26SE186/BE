import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, startServer } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let store;
let setPayosClient;
let plans;

/** payOS gia: ghi lai link da tao, tra trang thai do test dat; verify webhook theo chu ky "ok". */
function fakePayos() {
  const state = { created: [], status: new Map() };
  return {
    state,
    paymentRequests: {
      create: async (req) => {
        state.created.push(req);
        state.status.set(req.orderCode, { status: 'PENDING', amountPaid: 0 });
        return { paymentLinkId: `pl_${req.orderCode}`, checkoutUrl: `https://pay.payos.vn/web/pl_${req.orderCode}` };
      },
      get: async (orderCode) => ({ orderCode, ...state.status.get(orderCode), transactions: [{ reference: `FT${orderCode}` }] }),
    },
    webhooks: {
      verify: async (body) => {
        if (body.signature !== 'ok') throw new Error('Data not integrity');
        return body.data;
      },
    },
  };
}

before(async () => {
  if (skip) return;
  api = await startServer();
  ({ setPayosClient } = await import('../../src/clients/payos.js'));
  store = await import('../../src/modules/billing/billing.store.js');
  const { seedPlans } = await import('../../prisma/seed_plans.js');
  await seedPlans(prisma);
  plans = Object.fromEntries((await prisma.plan.findMany()).map((p) => [p.code, p]));
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

async function parentWithFree() {
  const f = await createParent();
  await prisma.wallet.create({ data: { userId: f.user.id } });
  await prisma.$transaction((tx) => store.ensureFreeSubscription(tx, f.user.id));
  return f;
}
const balance = async (userId) => (await prisma.wallet.findUnique({ where: { userId } })).creditBalance;
const activeSub = (userId) => prisma.subscription.findFirst({ where: { parentId: userId, status: 'active' }, include: { plan: true } });

test('goi Mien phi: co ngay mot dong subscriptions + 3 credit thang dau', { skip }, async () => {
  const f = await parentWithFree();
  assert.equal((await activeSub(f.user.id)).plan.code, 'FREE');
  assert.equal(await balance(f.user.id), 3);
  await prisma.$transaction((tx) => store.ensureFreeSubscription(tx, f.user.id));
  assert.equal(await balance(f.user.id), 3, 'goi lai khong cap them');
});

test('mua goi: link payOS dung so tien / noi dung 9 ky tu; tra tien -> goi moi + credit, credit cu giu', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const res = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_MONTH.id } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { order, checkoutUrl } = res.body.data;
  assert.equal(order.status, 'pending');
  assert.match(checkoutUrl, /^https:\/\/pay\.payos\.vn/);
  const req = payos.state.created[0];
  assert.equal(req.amount, 49000);
  assert.ok(req.description.length <= 9);
  assert.match(req.returnUrl, new RegExp(`orderId=${order.id}$`));

  // Chua tra: van pending, chua doi goi
  let got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'pending');
  assert.equal((await activeSub(f.user.id)).plan.code, 'FREE');

  payos.state.status.set(req.orderCode, { status: 'PAID', amountPaid: 49000 });
  got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'paid');
  const sub = await activeSub(f.user.id);
  assert.equal(sub.plan.code, 'FAMILY_MONTH');
  assert.equal(await balance(f.user.id), 3 + 20, 'credit Mien phi con lai duoc giu mot lan');
  assert.equal(await prisma.subscription.count({ where: { parentId: f.user.id, status: 'active' } }), 1);

  // Hoi lai / webhook trung: khong cap them
  await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  const hook = await api.request('POST', '/payments/payos/webhook', {
    body: { code: '00', desc: 'success', success: true, data: { orderCode: req.orderCode, amount: 49000, code: '00', reference: `FT${req.orderCode}` }, signature: 'ok' },
  });
  assert.equal(hook.status, 200);
  assert.equal(hook.body.data.processed, false);
  assert.equal(await balance(f.user.id), 23);
});

test('webhook: sai chu ky -> khong giao hang (van 200, co log); dung chu ky -> giao hang', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_YEAR.id } })).body.data;
  const orderCode = payos.state.created[0].orderCode;
  const body = (signature, amount = 490000) => ({ code: '00', desc: 'success', success: true, data: { orderCode, amount, code: '00', reference: `FT${orderCode}` }, signature });

  const forged = await api.request('POST', '/payments/payos/webhook', { body: body('forged') });
  assert.equal(forged.status, 200);
  assert.equal(forged.body.data.ok, false);
  assert.equal((await prisma.order.findUnique({ where: { id: order.id } })).status, 'pending');
  const log = await prisma.webhookLog.findFirst({ where: { payosOrderCode: BigInt(orderCode) }, orderBy: { id: 'desc' } });
  assert.equal(log.signatureValid, false);

  const short = await api.request('POST', '/payments/payos/webhook', { body: body('ok', 1000) });
  assert.equal(short.body.data.reason, 'amount_mismatch');

  const good = await api.request('POST', '/payments/payos/webhook', { body: body('ok') });
  assert.equal(good.body.data.processed, true);
  assert.equal((await activeSub(f.user.id)).plan.code, 'FAMILY_YEAR');

  // Request thu cua payOS luc dang ky URL: orderCode khong co -> 200, khong loi
  const probe = await api.request('POST', '/payments/payos/webhook', { body: { ...body('ok'), data: { orderCode: 123, amount: 3000, code: '00' } } });
  assert.equal(probe.status, 200);
  assert.equal(probe.body.data.reason, 'unknown_order');
});

test('huy tren payOS -> don cancelled, goi khong doi', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_MONTH.id } })).body.data;
  payos.state.status.set(payos.state.created[0].orderCode, { status: 'CANCELLED', amountPaid: 0 });
  const got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'cancelled');
  assert.equal((await activeSub(f.user.id)).plan.code, 'FREE');
});

test('chu ky goi: goi thang het ky -> credit het han, ve Mien phi; goi nam giua ky -> cap thang moi', { skip }, async () => {
  const f = await parentWithFree();
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({
      data: { buyerId: f.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()), items: { create: { itemType: 'plan', planId: plans.FAMILY_MONTH.id, unitPriceVnd: 49000n } } },
    });
    await store.fulfillOrder(tx, o.id, { now: new Date(now.getTime() - 40 * 864e5) });
  });
  assert.equal(await balance(f.user.id), 23);
  const r = await store.runBillingCycle(prisma, now);
  assert.ok(r.expired >= 1);
  assert.equal((await activeSub(f.user.id)).plan.code, 'FREE');
  assert.equal(await balance(f.user.id), 3, 'credit cu het han, cap 3 credit Mien phi');
  await store.runBillingCycle(prisma, now);
  assert.equal(await balance(f.user.id), 3, 'chay lai khong cap trung');

  const y = await parentWithFree();
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({
      data: { buyerId: y.user.id, subtotalVnd: 490000n, totalVnd: 490000n, payosOrderCode: BigInt(Date.now() + 7), items: { create: { itemType: 'plan', planId: plans.FAMILY_YEAR.id, unitPriceVnd: 490000n } } },
    });
    await store.fulfillOrder(tx, o.id, { now: new Date(now.getTime() - 35 * 864e5) });
  });
  await prisma.wallet.update({ where: { userId: y.user.id }, data: { creditBalance: 23 } }); // chi de de doc
  await store.runBillingCycle(prisma, now);
  assert.equal((await activeSub(y.user.id)).plan.code, 'FAMILY_YEAR');
  assert.equal(await balance(y.user.id), 20, 'thang moi: credit du het han, cap 20');
});

// Ngay 31 -> moc cap thang 2 la 30/11 (thang 11 khong co ngay 31). Truoc day moc nay bi tinh la "thang 0",
// trung key cap luc mua -> khong cap ma van het han credit cu (CI do ngay 05/12/2026). Ngay co dinh, khong phu
// thuoc ngay chay test.
test('chu ky goi: goi nam mua ngay 31 -> thang sau van cap credit, moc ke tiep 31/12', { skip }, async () => {
  const y = await parentWithFree();
  const bought = new Date('2026-10-31T13:00:00Z');
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({
      data: { buyerId: y.user.id, subtotalVnd: 490000n, totalVnd: 490000n, payosOrderCode: BigInt(Date.now() + 11), items: { create: { itemType: 'plan', planId: plans.FAMILY_YEAR.id, unitPriceVnd: 490000n } } },
    });
    await store.fulfillOrder(tx, o.id, { now: bought });
  });
  await prisma.wallet.update({ where: { userId: y.user.id }, data: { creditBalance: 23 } });
  const sub = await activeSub(y.user.id);
  assert.equal(sub.nextCreditGrantAt.toISOString(), '2026-11-30T13:00:00.000Z');

  await store.runBillingCycle(prisma, new Date('2026-12-05T13:00:00Z'));
  assert.equal(await balance(y.user.id), 20, 'thang 2: credit du het han, cap 20');
  assert.equal((await activeSub(y.user.id)).nextCreditGrantAt.toISOString(), '2026-12-31T13:00:00.000Z');
});

test('gia han: mua lai dung goi dang dung -> cong them thoi han vao ngay het han, khong tao ky moi, khong cap credit them', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const pay = async () => {
    const res = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_MONTH.id } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const req = payos.state.created.at(-1);
    payos.state.status.set(req.orderCode, { status: 'PAID', amountPaid: 49000 });
    const got = await api.request('GET', `/payments/orders/${res.body.data.order.id}`, { token: f.token });
    assert.equal(got.body.data.order.status, 'paid');
  };
  await pay();
  const first = await activeSub(f.user.id);
  const credits = await balance(f.user.id);

  await pay(); // gia han
  const renewed = await activeSub(f.user.id);
  assert.equal(renewed.id, first.id, 'cung mot ky, khong tao moi');
  assert.equal(renewed.periodStart.getTime(), first.periodStart.getTime());
  const expected = new Date(first.periodEnd);
  expected.setUTCMonth(expected.getUTCMonth() + 1);
  assert.equal(renewed.periodEnd.toISOString().slice(0, 10), expected.toISOString().slice(0, 10), 'het han + 1 thang');
  assert.equal(await balance(f.user.id), credits, 'credit thang toi cap theo lich, khong cap ngay');
  assert.equal(await prisma.subscription.count({ where: { parentId: f.user.id, status: 'active' } }), 1);
});

test('lich su credit: dong cap credit kem ten goi, dong giu / hoan credit AI kem ten truyen; moi nhat truoc, phan trang', { skip }, async () => {
  const f = await parentWithFree();
  const story = await prisma.story.create({ data: { ownerId: f.user.id, title: 'Bin đi học', length: 'short', entry: 'handwritten' } });
  const req = await prisma.aiRequest.create({
    data: { userId: f.user.id, requestType: 'story_text', storyId: story.id, idempotencyKey: `t:${story.id}`, status: 'failed', creditsCharged: 1 },
  });
  const now = Number(await balance(f.user.id));
  await prisma.walletLedger.createMany({
    data: [
      { userId: f.user.id, walletType: 'credit', entryType: 'credit_hold', amount: -1n, balanceAfter: BigInt(now - 1), idempotencyKey: `ai:${req.id}:hold`, refType: 'ai_request', refId: req.id },
      { userId: f.user.id, walletType: 'credit', entryType: 'credit_consume', amount: 0n, balanceAfter: BigInt(now - 1), idempotencyKey: `ai:${req.id}:consume`, refType: 'ai_request', refId: req.id },
      { userId: f.user.id, walletType: 'credit', entryType: 'credit_release', amount: 1n, balanceAfter: BigInt(now), idempotencyKey: `ai:${req.id}:release`, refType: 'ai_request', refId: req.id },
    ],
  });
  const res = await api.request('GET', '/subscriptions/me/credit-history', { token: f.token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { entries, pagination } = res.body.data;
  assert.deepEqual(entries.map((e) => e.entryType), ['credit_release', 'credit_hold', 'credit_grant'], 'bo dong consume, moi nhat truoc');
  assert.deepEqual(entries[1].context, { kind: 'ai', requestType: 'story_text', storyTitle: 'Bin đi học', characterName: null });
  assert.equal(entries[1].amount, -1);
  assert.equal(entries[2].context.kind, 'plan');
  assert.equal(pagination.total, 3);
  const page2 = await api.request('GET', '/subscriptions/me/credit-history?page=2&limit=2', { token: f.token });
  assert.deepEqual(page2.body.data.entries.map((e) => e.entryType), ['credit_grant']);
});

// ---------------------------------------------------------------------------
// Report 5: Order Pending -> Expired, NFR-04 webhook gui lai, dau vao bi tu choi.
// ---------------------------------------------------------------------------
test('don qua han thanh toan: Pending -> Expired boi cron; goi khong doi', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_MONTH.id } })).body.data;
  const row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(row.status, 'pending');
  // Gia lap da qua 15 phut: dua han thanh toan ve qua khu roi chay cron.
  await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const r = await store.runBillingCycle(prisma, new Date());
  assert.ok(r.ordersExpired >= 1);
  assert.equal((await prisma.order.findUnique({ where: { id: order.id } })).status, 'expired');
  assert.equal((await activeSub(f.user.id)).plan.code, 'FREE');
});

test('NFR-04: webhook PAID gui lai 3 lan -> chi giao 1 lan (1 don paid, 1 ky goi, 1 lan cap credit)', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FAMILY_MONTH.id } })).body.data;
  const orderCode = payos.state.created[0].orderCode;
  const body = { code: '00', desc: 'success', success: true, data: { orderCode, amount: Number(plans.FAMILY_MONTH.priceVnd), code: '00', reference: `FT${orderCode}` }, signature: 'ok' };
  const results = [];
  for (let i = 0; i < 3; i += 1) results.push((await api.request('POST', '/payments/payos/webhook', { body })).body.data);
  assert.deepEqual(results.map((r) => r.processed), [true, false, false]);
  assert.deepEqual(results.slice(1).map((r) => r.reason), ['already_processed', 'already_processed']);
  assert.equal((await prisma.order.findUnique({ where: { id: order.id } })).status, 'paid');
  assert.equal(await prisma.subscription.count({ where: { parentId: f.user.id, planId: plans.FAMILY_MONTH.id } }), 1);
  const grants = await prisma.walletLedger.count({ where: { userId: f.user.id, entryType: 'credit_grant' } });
  assert.equal(grants, 2, '1 lan cap goi Mien phi + 1 lan cap goi Gia dinh');
});

test('mua goi: planId khong ton tai -> 404; planId sai dinh dang -> 400; khong tao don', { skip }, async () => {
  setPayosClient(fakePayos());
  const f = await parentWithFree();
  const missing = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: '00000000-0000-4000-8000-000000000000' } });
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
  assert.equal((await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: 'abc' } })).status, 400);
  assert.equal(await prisma.order.count({ where: { buyerId: f.user.id } }), 0);
});
