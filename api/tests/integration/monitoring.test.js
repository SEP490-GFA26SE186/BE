import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createUser, createChild, createCharacter, getSeededTopic, startServer } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let topic;
let store;

before(async () => {
  if (skip) return;
  api = await startServer();
  topic = await getSeededTopic();
  store = await import('../../src/modules/billing/billing.store.js');
  await (await import('../../prisma/seed_plans.js')).seedPlans(prisma);
  const { platformSettingsData } = await import('../../prisma/seed_platform_settings.js');
  const mod = await prisma.user.findFirst({ where: { role: 'specialist' } });
  for (const { key, value } of platformSettingsData.filter((s) => /^(market|moderation)\./.test(s.key))) {
    await prisma.platformSetting.upsert({ where: { key }, update: {}, create: { key, value, updatedBy: mod.id } });
  }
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

/** Nguoi ban da duyet + truyen mien phi dang ban. Truyen ban them cung nguoi ban: truyen `seller`. */
async function publishedListing(existingSeller, { decidedAt = new Date() } = {}) {
  const s = existingSeller ?? (await withPlan('CREDIT_20'));
  if (!existingSeller) await prisma.sellerProfile.create({ data: { userId: s.user.id, displayName: `Người bán ${Date.now()}`, status: 'approved' } });
  const child = await createChild(s.user.id, 'Bin');
  const bin = await createCharacter(s.user.id, 'Bin', { childId: child.id });
  const story = (await call(s.token, 'POST', '/stories', {
    topicId: topic.id, length: 'custom', title: 'Truyện của Bin', useTts: false, characters: [{ characterId: bin.id, isMain: true }],
  })).body.data.story;
  for (const p of story.pages) await prisma.storyPage.update({ where: { id: p.id }, data: { contentText: `{NV1} ở trang ${p.pageOrder}.` } });
  await call(s.token, 'POST', `/stories/${story.id}/review`);
  const created = await call(s.token, 'POST', '/listings', {
    storyId: story.id, title: `Truyện thử giám sát ${Date.now()}`, priceVnd: 0, aliases: [{ token: '{NV1}', aliasName: 'Bống' }],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { listing } = created.body.data;
  await prisma.moderationReview.updateMany({ where: { listingId: listing.id }, data: { decision: 'approved', decidedAt } });
  await prisma.listing.update({ where: { id: listing.id }, data: { status: 'published', publishedAt: new Date() } });
  return { seller: s, listing };
}

/** Specialist nhan luot duyet, xem het trang, quyet dinh. */
async function decideReview(mod, reviewId, body) {
  const claim = await call(mod.token, 'POST', `/moderation/submissions/${reviewId}/claim`);
  assert.equal(claim.status, 200, JSON.stringify(claim.body));
  for (const p of claim.body.data.story.pages) await call(mod.token, 'POST', `/moderation/submissions/${reviewId}/pages/${p.id}/view`, {});
  return call(mod.token, 'POST', `/moderation/submissions/${reviewId}/decision`, body);
}

const report = (token, listingId, body = { category: 'scary' }) => call(token, 'POST', `/market/listings/${listingId}/reports`, body);

/** Phu huynh moi da nhan truyen mien phi (co quyen doc) -> bao cao duoc tinh vao nguong tu tam go. */
async function buyerOf(listingId) {
  const b = await withPlan('FREE');
  assert.equal((await call(b.token, 'POST', '/market/checkout', { listingId })).status, 201);
  return b;
}

test('bao cao: trung -> 409, tu bao cao truyen minh -> 422; du 3 nguoi khac nhau -> tu tam go, an khoi cho, be khong doc duoc', { skip }, async () => {
  const { seller, listing } = await publishedListing();
  const reader = await withPlan('FREE');
  assert.equal((await call(reader.token, 'POST', '/market/checkout', { listingId: listing.id })).status, 201);
  const kid = await createChild(reader.user.id, 'Na');
  assert.equal((await call(reader.token, 'POST', '/bookshelf', { childId: kid.id, storyId: listing.publishedStoryId })).status, 201);

  assert.equal((await report(seller.token, listing.id)).status, 422);
  const page = await prisma.storyPage.findFirst({ where: { storyId: listing.publishedStoryId }, orderBy: { pageOrder: 'asc' } });
  const first = await report(reader.token, listing.id, { category: 'scary', pageId: page.id, description: 'Trang 1 làm bé sợ.' });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.suspended, false);
  assert.equal((await report(reader.token, listing.id)).status, 409);

  // Nguoi chua mua bao cao duoc nhung khong tinh vao nguong (3 nguoi chua mua -> khong tu go).
  for (let i = 0; i < 3; i++) {
    const r = await report((await createParent()).token, listing.id, { category: 'other' });
    assert.deepEqual([r.status, r.body.data.suspended], [201, false]);
  }
  const others = [await buyerOf(listing.id), await buyerOf(listing.id)];
  assert.equal((await report(others[0].token, listing.id, { category: 'violent' })).body.data.suspended, false);
  const third = await report(others[1].token, listing.id, { category: 'other' });
  assert.equal(third.body.data.suspended, true);
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).status, 'suspended');

  assert.equal((await call(reader.token, 'GET', `/market/listings/${listing.id}`)).status, 404);
  const kid2 = await createChild(reader.user.id, 'Bông');
  const blocked = await call(reader.token, 'POST', '/bookshelf', { childId: kid2.id, storyId: listing.publishedStoryId });
  assert.equal(blocked.status, 422);
  assert.match(blocked.body.message, /tạm gỡ/);

  const mod = await createUser({ role: 'specialist' });
  const groups = (await call(mod.token, 'GET', '/moderation/reports')).body.data.groups;
  const g = groups.find((x) => x.listing.id === listing.id);
  assert.equal(g.reports.length, 6);
  assert.equal((await call(mod.token, 'GET', '/moderation/reports')).body.data.reportThreshold, 3);
  assert.equal(g.openReview.reviewType, 'report_followup');
  assert.equal(g.reports.find((r) => r.category === 'scary').pageOrder, 1);
  const queue = (await call(mod.token, 'GET', '/moderation/submissions')).body.data.queue;
  assert.equal(queue.find((q) => q.listingId === listing.id).openReports, 6);
});

test('hau kiem: go han -> archived + bao cao resolved + tu canh cao; giu -> ban lai + bao cao dismissed', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const { seller, listing } = await publishedListing();
  for (let i = 0; i < 3; i++) await report((await buyerOf(listing.id)).token, listing.id);
  const review = await prisma.moderationReview.findFirst({ where: { listingId: listing.id, decidedAt: null } });

  const wrong = await decideReview(mod, review.id, { decision: 'rejected', comment: 'x' });
  assert.equal(wrong.status, 422, 'hau kiem khong co quyet dinh tu choi');
  assert.equal((await decideReview(mod, review.id, { decision: 'taken_down' })).status, 422, 'go han phai co nhan xet');
  const down = await decideReview(mod, review.id, { decision: 'taken_down', comment: 'Cảnh đánh nhau quá đáng sợ cho bé 5 tuổi.' });
  assert.equal(down.status, 200, JSON.stringify(down.body));
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).status, 'archived');
  assert.deepEqual(
    [...new Set((await prisma.contentReport.findMany({ where: { listingId: listing.id } })).map((r) => r.status))],
    ['resolved'],
  );
  const mine = (await call(seller.token, 'GET', '/sellers/me/strikes')).body.data;
  assert.equal(mine.activeStrikes, 1);
  assert.equal(mine.strikes[0].source, 'takedown');
  assert.equal(mine.strikes[0].issuer, undefined, 'nguoi ban khong thay ten kiem duyet vien');
  // Go han da tu canh cao: ra them canh cao cung vi pham (cung nguon + luot duyet) -> 409, khong tinh hai lan.
  const dup = await call(mod.token, 'POST', '/moderation/strikes', { sellerId: seller.user.id, source: 'takedown', sourceId: review.id, reason: 'Cảnh cáo lại vi phạm này.' });
  assert.equal(dup.status, 409);
  const archived = (await call(mod.token, 'GET', '/moderation/listings?status=archived')).body.data.listings;
  assert.ok(archived.some((l) => l.id === listing.id));
  assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'listing.takedown', targetId: listing.id } }));
  // Luot hau kiem da quyet tren truyen da go -> khong quyet lai duoc.

  // Specialist chu dong tam go truyen khac, xem lai thay on -> giu
  const other = await publishedListing();
  assert.equal((await call(mod.token, 'POST', `/moderation/listings/${other.listing.id}/suspend`, { reason: 'Kiểm tra lại' })).status, 200);
  assert.equal((await call(mod.token, 'POST', `/moderation/listings/${other.listing.id}/suspend`, { reason: 'Kiểm tra lại' })).status, 409);
  const suspended = (await call(mod.token, 'GET', '/moderation/listings')).body.data.listings;
  const row = suspended.find((l) => l.id === other.listing.id);
  assert.equal(row.review.reviewType, 'report_followup');
  const keep = await decideReview(mod, row.review.id, { decision: 'approved' });
  assert.equal(keep.status, 200, JSON.stringify(keep.body));
  assert.equal((await prisma.listing.findUnique({ where: { id: other.listing.id } })).status, 'published');
  assert.equal(await prisma.creatorStrike.count({ where: { sellerId: other.seller.user.id } }), 0);
});

test('canh cao: du 3 -> khoa tai khoan ban (an truyen khoi cho); khang nghi -> Admin khac nguoi ra canh cao xet; chap thuan -> mo lai', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const admin = await createUser({ role: 'admin' });
  const { seller, listing } = await publishedListing();
  const buyer = await createParent();
  const strike = (n) => call(mod.token, 'POST', '/moderation/strikes', { sellerId: seller.user.id, source: 'report', reason: `Vi phạm lần ${n}: nội dung gây sợ.` });
  assert.equal((await strike(1)).body.data.sellerSuspended, false);
  await strike(2);
  const third = await strike(3);
  assert.equal(third.status, 201);
  assert.deepEqual([third.body.data.activeStrikes, third.body.data.sellerSuspended], [3, true]);
  assert.equal((await prisma.sellerProfile.findUnique({ where: { userId: seller.user.id } })).status, 'suspended');
  assert.equal((await call(buyer.token, 'GET', `/market/listings/${listing.id}`)).status, 404, 'nguoi ban bi khoa -> an truyen');

  const mine = (await call(seller.token, 'GET', '/sellers/me/strikes')).body.data;
  assert.equal(mine.sellerStatus, 'suspended');
  const target = mine.strikes[0];
  assert.equal((await call(seller.token, 'POST', `/sellers/me/strikes/${target.id}/appeal`, { reason: 'ngắn' })).status, 400);
  const ap = await call(seller.token, 'POST', `/sellers/me/strikes/${target.id}/appeal`, { reason: 'Truyện đã được sửa, cảnh này không có ý gây sợ cho bé.' });
  assert.equal(ap.status, 201, JSON.stringify(ap.body));
  assert.equal((await call(seller.token, 'POST', `/sellers/me/strikes/${target.id}/appeal`, { reason: 'Truyện đã được sửa, cảnh này không có ý gây sợ cho bé.' })).status, 409);
  assert.equal((await call(mod.token, 'GET', '/admin/appeals')).status, 403, 'Specialist khong xet khang nghi');

  const pending = (await call(admin.token, 'GET', '/admin/appeals')).body.data.appeals;
  assert.ok(pending.some((a) => a.id === ap.body.data.appealId && a.strike.seller.id === seller.user.id));
  assert.equal((await call(admin.token, 'POST', `/admin/appeals/${ap.body.data.appealId}/decision`, { approve: false })).status, 422, 'tu choi phai co ly do');
  const ok = await call(admin.token, 'POST', `/admin/appeals/${ap.body.data.appealId}/decision`, { approve: true, note: 'Đồng ý gỡ.' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual([ok.body.data.strikeRevoked, ok.body.data.sellerReinstated], [true, true]);
  assert.equal((await call(buyer.token, 'GET', `/market/listings/${listing.id}`)).status, 200);
  assert.equal((await call(admin.token, 'POST', `/admin/appeals/${ap.body.data.appealId}/decision`, { approve: true })).status, 409);

  // Admin tu ra canh cao thi khong tu xet khang nghi cua canh cao do
  const own = await call(admin.token, 'POST', '/moderation/strikes', { sellerId: seller.user.id, source: 'report', reason: 'Cảnh cáo do Admin ra.' });
  const ap2 = await call(seller.token, 'POST', `/sellers/me/strikes/${own.body.data.strikeId}/appeal`, { reason: 'Mong Admin xem lại giúp, truyện không vi phạm.' });
  assert.equal((await call(admin.token, 'POST', `/admin/appeals/${ap2.body.data.appealId}/decision`, { approve: true })).status, 403);
  assert.ok((await prisma.adminAuditLog.count({ where: { targetType: 'strike_appeal', targetId: ap.body.data.appealId } })) >= 1);
});

test('kiem tra ngau nhien: Specialist tao dot -> luot random_audit tren truyen dang ban, khong trung luot dang mo', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const { listing: fresh } = await publishedListing(); // vua duyet xong -> khong bi chon kiem lai
  await publishedListing(undefined, { decidedAt: new Date(Date.now() - 40 * 86_400_000) });
  const run = await call(mod.token, 'POST', '/moderation/audits/run', { count: 20 });
  assert.equal(run.status, 201, JSON.stringify(run.body));
  assert.ok(run.body.data.created >= 1);
  const reviews = await prisma.moderationReview.findMany({ where: { id: { in: run.body.data.reviewIds } }, include: { listing: true } });
  assert.ok(reviews.every((r) => r.reviewType === 'random_audit' && r.listing.status === 'published'));
  assert.ok(reviews.every((r) => r.listingId !== fresh.id), 'truyen vua duyet trong 30 ngay khong bi chon');
  for (const r of reviews) assert.equal(await prisma.moderationReview.count({ where: { listingId: r.listingId, decidedAt: null } }), 1);

  const audits = (await call(mod.token, 'GET', '/moderation/audits?open=true')).body.data.audits;
  assert.ok(run.body.data.reviewIds.every((id) => audits.some((a) => a.reviewId === id)));
  const keep = await decideReview(mod, run.body.data.reviewIds[0], { decision: 'approved' });
  assert.equal(keep.status, 200, JSON.stringify(keep.body));
  assert.equal(keep.body.data.listing.status, 'published');
});

test('canh bao AI: phu huynh nhieu luot bi chan -> gan co; tam khoa quyen dung AI -> sinh truyen 403; mo khoa', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const parent = await withPlan('CREDIT_20');
  const child = await createChild(parent.user.id, 'Bin');
  const bin = await createCharacter(parent.user.id, 'Bin', { childId: child.id });
  const mit = await createCharacter(parent.user.id, 'Mít');
  const created = await call(parent.token, 'POST', '/stories', {
    topicId: topic.id, length: 'short', title: 'Truyện AI', useTts: false, characters: [{ characterId: bin.id, isMain: true }, { characterId: mit.id, isMain: false }],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const story = created.body.data.story;
  for (let i = 0; i < 3; i++) {
    await prisma.aiRequest.create({
      data: { userId: parent.user.id, requestType: 'story_text', storyId: story.id, status: 'blocked', errorMessage: 'UNSAFE_CONTENT: nội dung bạo lực', idempotencyKey: `test-blocked-${story.id}-${i}` },
    });
  }
  const flags = (await call(mod.token, 'GET', '/moderation/ai-flags?days=7&min=3')).body.data.flags;
  const f = flags.find((x) => x.userId === parent.user.id);
  assert.ok(f, 'phu huynh bi gan co');
  assert.deepEqual([f.blocked, f.blockedRate, f.lastBlocked.storyTitle], [3, 100, 'Truyện AI']);
  assert.equal((await call(parent.token, 'GET', '/moderation/ai-flags')).status, 403);

  const block = await call(mod.token, 'POST', `/moderation/ai-flags/${parent.user.id}/block`, { days: 3, reason: 'Nhiều lần yêu cầu nội dung bạo lực' });
  assert.equal(block.status, 200, JSON.stringify(block.body));
  const gen = await call(parent.token, 'POST', `/stories/${story.id}/generate`);
  assert.equal(gen.status, 403);
  assert.match(gen.body.message, /tạm khoá/);
  assert.equal((await call(parent.token, 'GET', '/children')).status, 200, 'khong khoa ca tai khoan');

  await call(mod.token, 'POST', `/moderation/ai-flags/${parent.user.id}/block`, { days: 0 });
  assert.equal((await prisma.user.findUnique({ where: { id: parent.user.id } })).aiBlockedUntil, null);
  assert.equal(await prisma.adminAuditLog.count({ where: { targetId: parent.user.id, action: { in: ['ai.block', 'ai.unblock'] } } }), 2);
});

test('canh cao het han -> chu ky giam sat mo lai tai khoan ban; dong thoi khong chon trung dot kiem tra', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const { seller } = await publishedListing();
  for (let n = 1; n <= 3; n++) {
    await call(mod.token, 'POST', '/moderation/strikes', { sellerId: seller.user.id, source: 'report', reason: `Vi phạm lần ${n}: nội dung gây sợ.` });
  }
  assert.equal((await prisma.sellerProfile.findUnique({ where: { userId: seller.user.id } })).status, 'suspended');
  const { scheduleRandomAudits } = await import('../../src/modules/monitoring/monitoring.service.js');
  await scheduleRandomAudits(prisma);
  assert.equal((await prisma.sellerProfile.findUnique({ where: { userId: seller.user.id } })).status, 'suspended', 'con du canh cao -> van khoa');
  await prisma.creatorStrike.updateMany({ where: { sellerId: seller.user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const r = await scheduleRandomAudits(prisma);
  assert.ok(r.sellersReinstated >= 1);
  assert.equal((await prisma.sellerProfile.findUnique({ where: { userId: seller.user.id } })).status, 'approved');
});

test('phien ban moi: ban dang ban dang tam go -> khong duyet duoc (409) cho toi khi hau kiem xong; xong thi ban song song', { skip }, async () => {
  const mod = await createUser({ role: 'specialist' });
  const { seller, listing } = await publishedListing();
  const draft = (await call(seller.token, 'POST', `/listings/${listing.id}/draft`, {})).body.data.draft;
  const first = [...draft.pages].sort((x, y) => x.pageOrder - y.pageOrder)[0];
  assert.equal((await call(seller.token, 'PUT', `/stories/${draft.id}/pages/${first.id}`, { contentText: `Trang 1 bản mới ${Date.now()}.` })).status, 200);
  assert.equal((await call(seller.token, 'POST', `/stories/${draft.id}/review`)).status, 200);
  const v2 = await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { priceVnd: 0 });
  assert.equal(v2.status, 201, JSON.stringify(v2.body));
  assert.equal((await call(mod.token, 'POST', `/moderation/listings/${listing.id}/suspend`, { reason: 'Kiểm tra lại' })).status, 200);
  const sub = await prisma.moderationReview.findFirst({ where: { listingId: v2.body.data.listing.id, decidedAt: null } });
  const blocked = await decideReview(mod, sub.id, { decision: 'approved' });
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).status, 'suspended');
  // Hau kiem giu -> ban lai -> duyet phien ban moi duoc; hai ban cung dang ban.
  const follow = await prisma.moderationReview.findFirst({ where: { listingId: listing.id, decidedAt: null } });
  assert.equal((await decideReview(mod, follow.id, { decision: 'approved' })).status, 200);
  const ok = await decideReview(mod, sub.id, { decision: 'approved' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).status, 'published');
  assert.equal((await prisma.listing.findUnique({ where: { id: v2.body.data.listing.id } })).status, 'published');
});

test('don tra tien sau khi truyen bi tam go -> khong giao, tu mo yeu cau hoan tien', { skip }, async () => {
  const { listing } = await publishedListing();
  await prisma.listing.update({ where: { id: listing.id }, data: { priceVnd: 20000n } });
  const buyer = await withPlan('FREE');
  const order = await prisma.order.create({
    data: {
      buyerId: buyer.user.id, status: 'pending', subtotalVnd: 20000n, totalVnd: 20000n, payosOrderCode: BigInt(Date.now()), expiresAt: new Date(Date.now() + 900_000),
      items: { create: { itemType: 'listing', listingId: listing.id, unitPriceVnd: 20000n, sellerShareRate: 0.8, sellerAmountVnd: 16000n } },
    },
    include: { items: true },
  });
  await prisma.listing.update({ where: { id: listing.id }, data: { status: 'suspended' } });
  assert.equal(await prisma.$transaction((tx) => store.fulfillOrder(tx, order.id)), true);
  assert.equal(await prisma.entitlement.count({ where: { parentId: buyer.user.id, listingId: listing.id } }), 0);
  const refund = await prisma.refundRequest.findUnique({ where: { orderItemId: order.items[0].id } });
  assert.equal(refund.reason, store.UNAVAILABLE_REFUND_REASON);
});

test('bao cao dao truyen; chi tiet truyen tra myReport, gia sach tra market.reported', { skip }, async () => {
  const { listing } = await publishedListing();
  const reader = await buyerOf(listing.id);
  const kid = await createChild(reader.user.id, 'Mo');
  assert.equal((await call(reader.token, 'POST', '/bookshelf', { childId: kid.id, storyId: listing.publishedStoryId })).status, 201);

  const shelf = async () => (await call(reader.token, 'GET', `/bookshelf?childId=${kid.id}`)).body.data.find((i) => i.storyId === listing.publishedStoryId);
  assert.deepEqual((await shelf()).market, { listingId: listing.id, reported: false });
  assert.equal((await call(reader.token, 'GET', `/market/listings/${listing.id}`)).body.data.listing.myReport, null);

  const r = await report(reader.token, listing.id, { category: 'plagiarism', description: 'Giống hệt truyện khác.' });
  assert.equal(r.status, 201, JSON.stringify(r.body));

  const detail = (await call(reader.token, 'GET', `/market/listings/${listing.id}`)).body.data.listing;
  assert.equal(detail.myReport.category, 'plagiarism');
  assert.equal(detail.myReport.status, 'open');
  assert.deepEqual((await shelf()).market, { listingId: listing.id, reported: true });
});
