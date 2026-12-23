import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createUser, createChild, createCharacter, getSeededTopic, startServer, withTestLock, COUNTERS_LOCK } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let topic;
let store;
let earnings;
let admin;

before(async () => {
  if (skip) return;
  api = await startServer();
  topic = await getSeededTopic();
  store = await import('../../src/modules/billing/billing.store.js');
  earnings = await import('../../src/modules/wallets/earningLedger.js');
  await (await import('../../prisma/seed_plans.js')).seedPlans(prisma);
  const { platformSettingsData } = await import('../../prisma/seed_platform_settings.js');
  const mod = await prisma.user.findFirst({ where: { role: 'specialist' } });
  for (const { key, value } of platformSettingsData.filter((s) => /^(market|moderation)\./.test(s.key))) {
    await prisma.platformSetting.upsert({ where: { key }, update: {}, create: { key, value, updatedBy: mod.id } });
  }
  admin = await createUser({ role: 'admin' });
});

after(async () => {
  if (api) await api.close();
  await prisma.$disconnect();
});

const call = (token, method, path, body) => api.request(method, path, { token, body });

/** Phu huynh moi co ky Mien phi; `code` khac FREE -> tai khoan Gia dinh (nhu da mua goi credit, duoc ban). */
async function withPlan(code) {
  const f = await createParent();
  await prisma.wallet.create({ data: { userId: f.user.id } });
  await prisma.$transaction((tx) => store.grantWelcomeCredit(tx, f.user.id));
  if (code !== 'FREE') await prisma.user.update({ where: { id: f.user.id }, data: { familyUnlockedAt: new Date() } });
  return f;
}

/** Don da thanh toan (gia lap payOS xac nhan) + giao hang qua billing.store.fulfillOrder. */
async function buy(f, item, { paidAt = new Date(), payosOrderCode = null } = {}) {
  const total = item.unitPriceVnd;
  const order = await prisma.order.create({
    data: { buyerId: f.user.id, subtotalVnd: total, totalVnd: total, payosOrderCode: total > 0n ? payosOrderCode ?? BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000)) : null, items: { create: item } },
    include: { items: true },
  });
  await prisma.$transaction((tx) => store.fulfillOrder(tx, order.id, { now: paidAt }));
  return order;
}

async function publishedListing(price) {
  const s = await withPlan('CREDIT_20');
  await prisma.sellerProfile.create({ data: { userId: s.user.id, displayName: `Người bán ${Date.now()}`, status: 'approved' } });
  const child = await createChild(s.user.id, 'Bin');
  const bin = await createCharacter(s.user.id, 'Bin', { childId: child.id });
  const story = (await call(s.token, 'POST', '/stories', { topicId: topic.id, length: 'custom', title: 'Truyện', useTts: false, characters: [{ characterId: bin.id, isMain: true }] })).body.data.story;
  for (const p of story.pages) await prisma.storyPage.update({ where: { id: p.id }, data: { contentText: `{NV1} ở trang ${p.pageOrder}.` } });
  await call(s.token, 'POST', `/stories/${story.id}/review`);
  const { listing } = (await call(s.token, 'POST', '/listings', { storyId: story.id, title: `Truyện thử quản trị ${Date.now()}`, priceVnd: price, aliases: [{ token: '{NV1}', aliasName: 'Bống' }] })).body.data;
  await prisma.listing.update({ where: { id: listing.id }, data: { status: 'published', publishedAt: new Date() } });
  return { seller: s, listing };
}

const listingItem = (listing, price) => ({ itemType: 'listing', listingId: listing.id, unitPriceVnd: BigInt(price), sellerShareRate: 0.8, sellerAmountVnd: BigInt(price * 0.8) });

test('tai khoan: chi Admin; tim kiem; khoa -> chan request + khong tu khoa minh; tao Specialist', { skip }, async () => {
  const parent = await createParent();
  assert.equal((await call(parent.token, 'GET', '/admin/accounts')).status, 403);
  const list = await call(admin.token, 'GET', `/admin/accounts?search=${encodeURIComponent(parent.user.email)}`);
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.equal(list.body.data.accounts[0].id, parent.user.id);

  assert.equal((await call(admin.token, 'PATCH', `/admin/accounts/${admin.user.id}`, { isActive: false })).status, 422);
  assert.equal((await call(admin.token, 'PATCH', `/admin/accounts/${parent.user.id}`, { isActive: false })).status, 200);
  assert.equal((await call(parent.token, 'GET', '/children')).status, 401, 'tai khoan bi khoa');
  await call(admin.token, 'PATCH', `/admin/accounts/${parent.user.id}`, { isActive: true });
  assert.equal((await call(parent.token, 'GET', '/children')).status, 200);

  const tag = Date.now();
  const body = { email: `kdv${tag}@test.vn`, username: `kdv_${tag}`, fullName: 'Kiểm duyệt viên mới', password: 'matkhau123' };
  const m = await call(admin.token, 'POST', '/admin/accounts/moderators', body);
  assert.equal(m.status, 201, JSON.stringify(m.body));
  assert.equal(m.body.data.account.role, 'specialist');
  assert.equal((await call(admin.token, 'POST', '/admin/accounts/moderators', body)).status, 409);
  const login = await api.request('POST', '/auth/login', { body: { emailOrUsername: body.email, password: body.password } });
  assert.ok([200, 201].includes(login.status), JSON.stringify(login.body));
});

test('goi + bac gia: sua goi ghi nhat ky, goi Mien phi giu 0d; bac gia dang dung khong doi so tien', { skip }, async () => {
  const plans = (await call(admin.token, 'GET', '/admin/plans')).body.data.plans;
  const free = plans.find((p) => p.code === 'FREE');
  assert.equal((await call(admin.token, 'PUT', `/admin/plans/${free.id}`, { priceVnd: 1000 })).status, 422);
  assert.equal((await call(admin.token, 'PUT', `/admin/plans/${free.id}`, { isActive: false })).status, 422);
  // Goi rieng cho test (khong sua goi seed: test chu ky goi chay song song doc credit cua chung)
  const code = `TEST_${Date.now()}`;
  const body = { code, name: 'Gói thử', priceVnd: 1000, credits: 1, isActive: false };
  const newPlan = await call(admin.token, 'POST', '/admin/plans', body);
  assert.equal(newPlan.status, 201, JSON.stringify(newPlan.body));
  assert.equal((await call(admin.token, 'POST', '/admin/plans', body)).status, 409);
  const planId = newPlan.body.data.plan.id;
  const upd = await call(admin.token, 'PUT', `/admin/plans/${planId}`, { credits: 2, priceVnd: 2000 });
  assert.equal(upd.status, 200, JSON.stringify(upd.body));
  assert.deepEqual([upd.body.data.plan.credits, upd.body.data.plan.priceVnd, upd.body.data.plan.kind], [2, 2000, 'pack']);
  assert.ok(await prisma.adminAuditLog.count({ where: { action: 'plan.update', targetId: planId } }));
  await prisma.adminAuditLog.deleteMany({ where: { targetId: planId } });
  await prisma.plan.delete({ where: { code } });

});

test('cau hinh: sua theo danh sach, rang buoc cheo, khoa ngoai danh sach -> 422', { skip }, async () => {
  const s = (await call(admin.token, 'GET', '/admin/settings')).body.data;
  assert.ok(s.settings.some((x) => x.key === 'market.seller_share_rate'));
  assert.equal((await call(admin.token, 'PUT', '/admin/settings/story_layout.short', { value: 3 })).status, 422);
  assert.equal((await call(admin.token, 'PUT', '/admin/settings/market.refund_window_days', { value: 10 })).status, 422, 'dai hon so ngay giu');
  const ok = await call(admin.token, 'PUT', '/admin/settings/moderation.audit_per_week', { value: 4 });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.data.setting.value, 4);
  await call(admin.token, 'PUT', '/admin/settings/moderation.audit_per_week', { value: 3 });
});

test('hoan tien truyen: phu huynh yeu cau trong han -> giu doanh thu (cron bo qua) -> Admin duyet: thu hoi quyen doc, go gia sach, tru doanh thu', { skip }, async () => {
  const { seller, listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  // Tra hom nay: doanh thu giu toi +3 ngay (cron cua test khac chay song song khong mo khoa duoc).
  const order = await buy(buyer, listingItem(listing, 19000));
  const item = order.items[0];
  const kid = await createChild(buyer.user.id, 'Na');
  assert.equal((await call(buyer.token, 'POST', '/bookshelf', { childId: kid.id, storyId: listing.publishedStoryId })).status, 201);

  await prisma.order.update({ where: { id: order.id }, data: { paidAt: new Date(Date.now() - 4 * 86_400_000) } });
  const mine = (await call(buyer.token, 'GET', '/payments/orders')).body.data;
  const row = mine.orders.find((o) => o.id === order.id).items[0];
  assert.equal(row.refundable, false, 'qua 3 ngay -> het han');
  assert.equal((await call(buyer.token, 'POST', `/payments/order-items/${item.id}/refund`, { reason: 'Truyện không như mô tả.' })).status, 422);

  await prisma.order.update({ where: { id: order.id }, data: { paidAt: new Date() } });
  const req = await call(buyer.token, 'POST', `/payments/order-items/${item.id}/refund`, { reason: 'Truyện không như mô tả, bé không thích.' });
  assert.equal(req.status, 201, JSON.stringify(req.body));
  assert.equal((await call(buyer.token, 'POST', `/payments/order-items/${item.id}/refund`, { reason: 'Gửi lại lần nữa cho chắc.' })).status, 409);

  // Doanh thu toi han (cron chay sau 4 ngay) nhung dang co yeu cau hoan -> khong mo khoa
  const later = new Date(Date.now() + 4 * 86_400_000);
  await earnings.releaseDueEarnings(prisma, later, { userId: seller.user.id });
  assert.equal(Number((await prisma.wallet.findUnique({ where: { userId: seller.user.id } })).earningPendingVnd), 15200);

  const pending = (await call(admin.token, 'GET', '/admin/refunds')).body.data.refunds.find((r) => r.id === req.body.data.refund.id);
  assert.deepEqual([pending.item.unitPriceVnd, pending.impact.earningState], [19000, 'pending']);
  assert.equal((await call(admin.token, 'POST', `/admin/refunds/${pending.id}/decision`, { approve: true })).status, 422, 'thieu ma giao dich');
  const ok = await call(admin.token, 'POST', `/admin/refunds/${pending.id}/decision`, { approve: true, bankTransactionRef: 'FT26101800001' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));

  assert.equal((await prisma.orderItem.findUnique({ where: { id: item.id } })).status, 'refunded');
  assert.ok((await prisma.entitlement.findFirst({ where: { parentId: buyer.user.id, listingId: listing.id } })).revokedAt);
  assert.equal(await prisma.bookshelfItem.count({ where: { childId: kid.id } }), 0);
  const w = await prisma.wallet.findUnique({ where: { userId: seller.user.id } });
  assert.deepEqual([Number(w.earningPendingVnd), Number(w.earningAvailableVnd)], [0, 0]);
  await earnings.releaseDueEarnings(prisma, later, { userId: seller.user.id }); // khoan da hoan -> khong mo khoa (khong lam am)
  assert.equal(Number((await prisma.wallet.findUnique({ where: { userId: seller.user.id } })).earningPendingVnd), 0);
  assert.equal((await call(admin.token, 'POST', `/admin/refunds/${pending.id}/decision`, { approve: true, bankTransactionRef: 'x' })).status, 409);
  const after = (await call(buyer.token, 'GET', '/payments/orders')).body.data.orders.find((o) => o.id === order.id).items[0];
  assert.deepEqual([after.status, after.refund.status], ['refunded', 'approved']);
});

test('hoan tien truyen: Admin tu choi phai ghi ly do -> nguoi mua giu quyen doc, doanh thu nguoi ban khong doi, khong gui lai duoc', { skip }, async () => {
  const { seller, listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  const order = await buy(buyer, listingItem(listing, 19000));
  const path = `/payments/order-items/${order.items[0].id}/refund`;
  const other = await createParent();
  assert.equal((await call(other.token, 'POST', path, { reason: 'Không phải đơn của tôi.' })).status, 404);
  const { refund } = (await call(buyer.token, 'POST', path, { reason: 'Truyện không như mô tả.' })).body.data;
  const decide = (token, body) => call(token, 'POST', `/admin/refunds/${refund.id}/decision`, body);
  assert.equal((await decide(buyer.token, { approve: false, note: 'tự quyết' })).status, 403);
  assert.equal((await decide(admin.token, { approve: false })).status, 422, 'thieu ly do');
  assert.equal((await decide(admin.token, { approve: false, note: 'Bé đã đọc xong truyện.' })).status, 200);
  const entitlement = await prisma.entitlement.findFirst({ where: { parentId: buyer.user.id, listingId: listing.id } });
  assert.equal(entitlement.revokedAt, null);
  assert.equal(Number((await prisma.wallet.findUnique({ where: { userId: seller.user.id } })).earningPendingVnd), 15200);
  const row = (await call(buyer.token, 'GET', '/payments/orders')).body.data.orders.find((o) => o.id === order.id).items[0];
  assert.equal(row.refund.status, 'rejected');
  assert.equal((await call(buyer.token, 'POST', path, { reason: 'Gửi lại sau khi bị từ chối.' })).status, 409);
});

test('hoan tien truyen: doanh thu da mo khoa va nguoi ban da rut het -> duyet bi chan 422, khong thay doi gi', { skip }, async () => {
  const { seller, listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  const order = await buy(buyer, listingItem(listing, 19000));
  await earnings.releaseDueEarnings(prisma, new Date(Date.now() + 4 * 86_400_000), { userId: seller.user.id });
  // Gia lap nguoi ban da rut: so du co the rut ve 0 (duong rut that: withdrawals.test.js).
  await prisma.wallet.update({ where: { userId: seller.user.id }, data: { earningAvailableVnd: 0n } });
  // API khong con nhan yeu cau sau khi da mo khoa (test duoi) -> tao thang de kiem luoi an toan luc duyet
  // (du lieu cu / chay dua giua cron va yeu cau).
  const refund = await prisma.refundRequest.create({ data: { orderItemId: order.items[0].id, requesterId: buyer.user.id, reason: 'Truyện không như mô tả.' } });
  const res = await call(admin.token, 'POST', `/admin/refunds/${refund.id}/decision`, { approve: true, bankTransactionRef: 'FT1' });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.match(res.body.message, /đã rút phần doanh thu/);
  assert.equal((await prisma.refundRequest.findUnique({ where: { id: refund.id } })).status, 'pending');
  assert.equal((await prisma.orderItem.findUnique({ where: { id: order.items[0].id } })).status, 'active');
  assert.equal((await prisma.entitlement.findFirst({ where: { parentId: buyer.user.id, listingId: listing.id } })).revokedAt, null);
});

test('hoan tien truyen: doanh thu da mo khoa som (tua thoi gian) -> het han hoan ngay, du chua qua paidAt + han', { skip }, async () => {
  const { seller, listing } = await publishedListing(21000);
  const buyer = await withPlan('FREE');
  const order = await buy(buyer, listingItem(listing, 21000));
  const itemId = order.items[0].id;
  const rowOf = async () => (await call(buyer.token, 'GET', '/payments/orders')).body.data.orders.find((o) => o.id === order.id).items[0];
  assert.equal((await rowOf()).refundable, true, 'vua mua: con han');
  await earnings.releaseDueEarnings(prisma, new Date(Date.now() + 4 * 86_400_000), { userId: seller.user.id });
  const row = await rowOf();
  assert.deepEqual([row.refundable, row.reason], [false, 'expired']);
  assert.ok(new Date(row.deadline) <= new Date(), 'deadline = luc mo khoa');
  const res = await call(buyer.token, 'POST', `/payments/order-items/${itemId}/refund`, { reason: 'Truyện không như mô tả.' });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  assert.equal(await prisma.refundRequest.count({ where: { orderItemId: itemId } }), 0);
});

test('goi credit khong hoan tien: refundable false + yeu cau -> 422; credit va quyen Gia dinh giu nguyen', { skip }, async () => {
  const parent = await withPlan('FREE');
  const pack = await prisma.plan.findUnique({ where: { code: 'CREDIT_20' } });
  const order = await buy(parent, { itemType: 'plan', planId: pack.id, unitPriceVnd: pack.priceVnd });
  const mine = (await call(parent.token, 'GET', '/payments/orders')).body.data;
  assert.equal(mine.orders.find((o) => o.id === order.id).items[0].refundable, false);
  const res = await call(parent.token, 'POST', `/payments/order-items/${order.items[0].id}/refund`, { reason: 'Mua nhầm gói, muốn hoàn lại.' });
  assert.equal(res.status, 422, JSON.stringify(res.body));
  const user = await prisma.user.findUnique({ where: { id: parent.user.id }, include: { wallet: true } });
  assert.ok(user.familyUnlockedAt);
  assert.equal(Number(user.wallet.creditBalance), 3 + pack.credits, 'Mien phi 3 + goi 20, cong don');
});

test('tai chinh: tong quan co doanh thu / hoa hong / lai lo; doi soat vi khop, sua bo dem truyen', { skip }, async () => {
  const { listing } = await publishedListing(29000);
  const buyer = await withPlan('FREE');
  await buy(buyer, listingItem(listing, 29000));
  const s = await call(admin.token, 'GET', '/admin/finance/summary?range=today');
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const d = s.body.data;
  assert.ok(d.revenue.listingGross >= 29000);
  assert.equal(d.revenue.commission, d.revenue.listingGross - d.revenue.sellerPayable);
  assert.equal(d.pnl.grossProfit, d.revenue.platformRevenue - d.aiCost.totalVnd);
  assert.equal(d.series.length, 1);

  await prisma.listing.update({ where: { id: listing.id }, data: { purchaseCount: 99 } });
  const rec = (await call(admin.token, 'GET', '/admin/finance/reconciliation')).body.data;
  assert.equal(rec.walletMismatches.filter((m) => m.userId === buyer.user.id).length, 0);
  assert.ok(rec.counterDrift.some((c) => c.listingId === listing.id && c.paidActual === 1));
  // fix-counters dat lai bo dem moi listing -> doi market test 'ban chay' (bo dem gia) xong
  const fix = await withTestLock(COUNTERS_LOCK, () => call(admin.token, 'POST', '/admin/finance/reconciliation/fix-counters'));
  assert.ok(fix.body.data.fixed >= 1);
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).purchaseCount, 1);

  const logs = (await call(admin.token, 'GET', '/admin/audit-logs?action=reconcile')).body.data.logs;
  assert.equal(logs[0].action, 'reconcile.fix_counters');

  // Thao tac cua Specialist (chan AI, an danh gia) cung loc duoc.
  const filters = (await call(admin.token, 'GET', '/admin/audit-logs')).body.data.prefixes;
  for (const p of ['withdrawal', 'ai', 'review']) assert.ok(filters.includes(p), p);
  await prisma.adminAuditLog.create({ data: { actorId: admin.user.id, action: 'ai.block', targetType: 'user', targetId: admin.user.id } });
  const ai = (await call(admin.token, 'GET', '/admin/audit-logs?action=ai')).body.data.logs;
  assert.ok(ai.length >= 1 && ai.every((l) => l.action.startsWith('ai.')));
});

// ---------------------------------------------------------------------------
// Report 5: thieu quyen / dau vao bi tu choi o thong ke tai chinh.
// ---------------------------------------------------------------------------
test('tai chinh Admin: phu huynh, nguoi ban, Specialist -> 403', { skip }, async () => {
  const parent = await createParent();
  const seller = await createParent();
  await prisma.sellerProfile.create({ data: { userId: seller.user.id, displayName: `NB ${Date.now()}`, status: 'approved' } });
  const spec = await createUser({ role: 'specialist' });
  for (const u of [parent, seller, spec]) {
    assert.equal((await call(u.token, 'GET', '/admin/finance/summary?range=30d')).status, 403);
    assert.equal((await call(u.token, 'GET', '/admin/finance/reconciliation')).status, 403);
  }
});

test('tai chinh Admin: khoang thoi gian ngoai danh sach (2d, all) -> 400; 7d -> 200', { skip }, async () => {
  const admin = await createUser({ role: 'admin' });
  for (const range of ['2d', 'all', '']) {
    assert.equal((await call(admin.token, 'GET', `/admin/finance/summary?range=${range}`)).status, 400, `range=${range}`);
  }
  assert.equal((await call(admin.token, 'GET', '/admin/finance/summary?range=7d')).status, 200);
});

test('hoan tien truyen: cau tra loi cua be tren truyen da hoan khong vao bao cao EQ; mua lai -> tinh lai', { skip }, async () => {
  const { listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  const kid = await createChild(buyer.user.id, 'Na');
  const order = await buy(buyer, listingItem(listing, 19000));

  // Be doc luot dau, tra loi 1 cau co diem tren ban published.
  const sub = await prisma.eqSubSkill.findFirst({ where: { isActive: true }, include: { skill: true } });
  const page = await prisma.storyPage.findFirst({ where: { storyId: listing.publishedStoryId }, orderBy: { pageOrder: 'asc' } });
  const checkpoint =
    (await prisma.storyCheckpoint.findFirst({ where: { storyId: listing.publishedStoryId } })) ??
    (await prisma.storyCheckpoint.create({ data: { storyId: listing.publishedStoryId, afterPageId: page.id, type: 'reflection' } }));
  const session = await prisma.playSession.create({ data: { childId: kid.id, storyId: listing.publishedStoryId, isFirstPlay: true, status: 'completed', completedAt: new Date() } });
  await prisma.checkpointAnswer.create({ data: { sessionId: session.id, checkpointId: checkpoint.id, subSkillId: sub.id, skillId: sub.skillId, score: 1 } });

  // Doc lai lan 2 (cung truyen) -> "truyen da doc xong" van chi 1.
  await prisma.playSession.create({ data: { childId: kid.id, storyId: listing.publishedStoryId, isFirstPlay: false, status: 'completed', completedAt: new Date() } });

  const items = async () => {
    const res = await call(buyer.token, 'GET', `/children/${kid.id}/eq-journey`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const comp = res.body.data.competencies.find((c) => c.caselCode === sub.skill.caselCode);
    const overview = (await call(buyer.token, 'GET', `/children/${kid.id}/overview`)).body.data;
    const listed = (await call(buyer.token, 'GET', '/children')).body.data;
    const inList = (Array.isArray(listed) ? listed : listed.children).find((c) => c.id === kid.id).completedSessionsCount;
    assert.equal(inList, overview.readingStats.completedStories, 'danh sach be va tong quan cung so');
    return { items: comp.subSkills.find((s) => s.id === sub.id).items, evidence: res.body.data.evidence.length, completed: overview.readingStats.completedStories };
  };
  assert.deepEqual(await items(), { items: 1, evidence: 1, completed: 1 });

  const req = await call(buyer.token, 'POST', `/payments/order-items/${order.items[0].id}/refund`, { reason: 'Truyện không như mô tả, bé không thích.' });
  assert.equal(req.status, 201, JSON.stringify(req.body));
  assert.deepEqual(await items(), { items: 1, evidence: 1, completed: 1 }, 'chua duyet -> van tinh');
  const ok = await call(admin.token, 'POST', `/admin/refunds/${req.body.data.refund.id}/decision`, { approve: true, bankTransactionRef: 'FT26120800001' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(await items(), { items: 0, evidence: 0, completed: 0 }, 'da hoan -> bo khoi bao cao');
  assert.equal(await prisma.checkpointAnswer.count({ where: { sessionId: session.id } }), 1, 'khong xoa du lieu');

  // Mua lai -> co quyen doc -> cau tra loi cu tinh lai.
  await buy(buyer, listingItem(listing, 19000));
  assert.deepEqual(await items(), { items: 1, evidence: 1, completed: 1 });
});
