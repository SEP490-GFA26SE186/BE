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
  await prisma.$transaction((tx) => store.grantWelcomeCredit(tx, f.user.id));
  return f;
}
const balance = async (userId) => (await prisma.wallet.findUnique({ where: { userId } })).creditBalance;

test('qua dang ky: tang 3 credit mot lan, khong tao subscriptions; goi lai khong tang them', { skip }, async () => {
  const f = await parentWithFree();
  assert.equal(await balance(f.user.id), 3);
  assert.equal(await prisma.subscription.count({ where: { parentId: f.user.id } }), 0);
  await prisma.$transaction((tx) => store.grantWelcomeCredit(tx, f.user.id));
  assert.equal(await balance(f.user.id), 3, 'goi lai khong cap them');
});

test('dang ky qua API -> co 3 credit qua dang ky', { skip }, async () => {
  const u = `w${Date.now()}`;
  const res = await api.request('POST', '/auth/register', { body: { email: `${u}@test.local`, username: u, fullName: 'Ba Test', password: 'Password123!' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const user = await prisma.user.findUnique({ where: { email: `${u}@test.local` } });
  assert.equal(await balance(user.id), 3);
});

const familyAt = async (userId) => (await prisma.user.findUnique({ where: { id: userId }, select: { familyUnlockedAt: true } })).familyUnlockedAt;

test('mua goi credit: link payOS dung so tien / noi dung 9 ky tu; tra tien -> cong credit (cong don) + mo Gia dinh', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const res = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.CREDIT_20.id } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const { order, checkoutUrl } = res.body.data;
  assert.equal(order.status, 'pending');
  assert.match(checkoutUrl, /^https:\/\/pay\.payos\.vn/);
  const req = payos.state.created[0];
  assert.equal(req.amount, 49000);
  assert.ok(req.description.length <= 9);
  assert.match(req.returnUrl, new RegExp(`orderId=${order.id}$`));

  // Chua tra: van pending, chua cong credit, chua Gia dinh
  let got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'pending');
  assert.equal(await balance(f.user.id), 3);
  assert.equal(await familyAt(f.user.id), null);

  payos.state.status.set(req.orderCode, { status: 'PAID', amountPaid: 49000 });
  got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'paid');
  assert.equal(await balance(f.user.id), 3 + 20, 'credit Mien phi giu nguyen, cong 20');
  assert.ok(await familyAt(f.user.id));
  assert.equal(await prisma.subscription.count({ where: { parentId: f.user.id } }), 0, 'mua goi khong tao subscriptions');

  // Hoi lai / webhook trung: khong cong them
  await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  const hook = await api.request('POST', '/payments/payos/webhook', {
    body: { code: '00', desc: 'success', success: true, data: { orderCode: req.orderCode, amount: 49000, code: '00', reference: `FT${req.orderCode}` }, signature: 'ok' },
  });
  assert.equal(hook.status, 200);
  assert.equal(hook.body.data.processed, false);
  assert.equal(await balance(f.user.id), 23);

  const me = (await api.request('GET', '/subscriptions/me', { token: f.token })).body.data;
  assert.deepEqual([me.tier, me.creditBalance, me.limits.canSell], ['family', 23, true]);
});

test('mua lai goi credit -> cong don, ngay mo Gia dinh giu lan dau; goi Mien phi khong mua duoc (422)', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const pay = async (plan) => {
    const res = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plan.id } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const req = payos.state.created.at(-1);
    payos.state.status.set(req.orderCode, { status: 'PAID', amountPaid: Number(plan.priceVnd) });
    assert.equal((await api.request('GET', `/payments/orders/${res.body.data.order.id}`, { token: f.token })).body.data.order.status, 'paid');
  };
  await pay(plans.CREDIT_20);
  const first = await familyAt(f.user.id);
  await pay(plans.CREDIT_60);
  assert.equal(await balance(f.user.id), 3 + 20 + 60);
  assert.equal((await familyAt(f.user.id)).getTime(), first.getTime());

  const free = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.FREE.id } });
  assert.equal(free.status, 422, JSON.stringify(free.body));
});

test('webhook: sai chu ky -> khong giao hang (van 200, co log); dung chu ky -> giao hang', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.CREDIT_60.id } })).body.data;
  const orderCode = payos.state.created[0].orderCode;
  const body = (signature, amount = 119000) => ({ code: '00', desc: 'success', success: true, data: { orderCode, amount, code: '00', reference: `FT${orderCode}` }, signature });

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
  assert.equal(await balance(f.user.id), 3 + 60);

  // Request thu cua payOS luc dang ky URL: orderCode khong co -> 200, khong loi
  const probe = await api.request('POST', '/payments/payos/webhook', { body: { ...body('ok'), data: { orderCode: 123, amount: 3000, code: '00' } } });
  assert.equal(probe.status, 200);
  assert.equal(probe.body.data.reason, 'unknown_order');
});

test('huy tren payOS -> don cancelled, khong cong credit, khong mo Gia dinh', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.CREDIT_20.id } })).body.data;
  payos.state.status.set(payos.state.created[0].orderCode, { status: 'CANCELLED', amountPaid: 0 });
  const got = await api.request('GET', `/payments/orders/${order.id}`, { token: f.token });
  assert.equal(got.body.data.order.status, 'cancelled');
  assert.equal(await balance(f.user.id), 3);
  assert.equal(await familyAt(f.user.id), null);
});

test('cron: khong con tang credit hang thang (credit giu nguyen, quyen Gia dinh giu nguyen); van dong don qua han', { skip }, async () => {
  const f = await parentWithFree();
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({
      data: { buyerId: f.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()), items: { create: { itemType: 'plan', planId: plans.CREDIT_20.id, unitPriceVnd: 49000n } } },
    });
    await store.fulfillOrder(tx, o.id, { now: new Date(Date.now() - 60 * 864e5) });
  });
  const stale = await prisma.order.create({
    data: { buyerId: f.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()) + 7n, expiresAt: new Date(Date.now() - 60_000), items: { create: { itemType: 'plan', planId: plans.CREDIT_20.id, unitPriceVnd: 49000n } } },
  });
  const r = await store.runBillingCycle(prisma, new Date(Date.now() + 90 * 864e5)); // 3 thang sau
  assert.ok(r.ordersExpired >= 1);
  assert.equal((await prisma.order.findUnique({ where: { id: stale.id } })).status, 'expired');
  assert.equal(await balance(f.user.id), 23, 'khong tang, khong het han');
  assert.ok(await familyAt(f.user.id), 'khong mua them van la Gia dinh');
  const me = (await api.request('GET', '/subscriptions/me', { token: f.token })).body.data;
  assert.deepEqual([me.tier, me.limits.maxChildren, me.limits.maxCharacters], ['family', 3, 20]);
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
  assert.deepEqual(entries[2].context, { kind: 'welcome' });
  assert.equal(pagination.total, 3);
  const page2 = await api.request('GET', '/subscriptions/me/credit-history?page=2&limit=2', { token: f.token });
  assert.deepEqual(page2.body.data.entries.map((e) => e.entryType), ['credit_grant']);

  // Mua goi credit -> dong cong credit kem ten goi (kind 'pack')
  await prisma.$transaction(async (tx) => {
    const o = await tx.order.create({
      data: { buyerId: f.user.id, subtotalVnd: 49000n, totalVnd: 49000n, payosOrderCode: BigInt(Date.now()) * 10n, items: { create: { itemType: 'plan', planId: plans.CREDIT_20.id, unitPriceVnd: 49000n } } },
    });
    await store.fulfillOrder(tx, o.id);
  });
  const top = (await api.request('GET', '/subscriptions/me/credit-history?limit=1', { token: f.token })).body.data.entries[0];
  assert.deepEqual([top.entryType, top.amount, top.context], ['credit_grant', 20, { kind: 'pack', planName: plans.CREDIT_20.name }]);
});

// ---------------------------------------------------------------------------
// Report 5: Order Pending -> Expired, NFR-04 webhook gui lai, dau vao bi tu choi.
// ---------------------------------------------------------------------------
test('don qua han thanh toan: Pending -> Expired boi cron; khong cong credit, khong mo Gia dinh', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.CREDIT_20.id } })).body.data;
  const row = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(row.status, 'pending');
  // Gia lap da qua 15 phut: dua han thanh toan ve qua khu roi chay cron.
  await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const r = await store.runBillingCycle(prisma, new Date());
  assert.ok(r.ordersExpired >= 1);
  assert.equal((await prisma.order.findUnique({ where: { id: order.id } })).status, 'expired');
  assert.equal(await balance(f.user.id), 3, 'khong cong credit goi');
  assert.equal(await familyAt(f.user.id), null);
});

test('NFR-04: webhook PAID gui lai 3 lan -> chi giao 1 lan (1 don paid, 1 lan cap credit)', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const f = await parentWithFree();
  const { order } = (await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: plans.CREDIT_20.id } })).body.data;
  const orderCode = payos.state.created[0].orderCode;
  const body = { code: '00', desc: 'success', success: true, data: { orderCode, amount: Number(plans.CREDIT_20.priceVnd), code: '00', reference: `FT${orderCode}` }, signature: 'ok' };
  const results = [];
  for (let i = 0; i < 3; i += 1) results.push((await api.request('POST', '/payments/payos/webhook', { body })).body.data);
  assert.deepEqual(results.map((r) => r.processed), [true, false, false]);
  assert.deepEqual(results.slice(1).map((r) => r.reason), ['already_processed', 'already_processed']);
  assert.equal((await prisma.order.findUnique({ where: { id: order.id } })).status, 'paid');
  assert.equal(await balance(f.user.id), 3 + plans.CREDIT_20.credits);
  const grants = await prisma.walletLedger.count({ where: { userId: f.user.id, entryType: 'credit_grant' } });
  assert.equal(grants, 2, '1 lan qua dang ky + 1 lan cap goi credit');
});

test('mua goi: planId khong ton tai -> 404; planId sai dinh dang -> 400; khong tao don', { skip }, async () => {
  setPayosClient(fakePayos());
  const f = await parentWithFree();
  const missing = await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: '00000000-0000-4000-8000-000000000000' } });
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
  assert.equal((await api.request('POST', '/payments/plans/checkout', { token: f.token, body: { planId: 'abc' } })).status, 400);
  assert.equal(await prisma.order.count({ where: { buyerId: f.user.id } }), 0);
});
