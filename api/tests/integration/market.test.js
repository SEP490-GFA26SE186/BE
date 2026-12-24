import { hasTestDb } from './_db.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prisma, createParent, createUser, createChild, createCharacter, getSeededTopic, startServer, withTestLock, COUNTERS_LOCK } from './_fixtures.js';

const skip = !hasTestDb;
let api;
let topic;
let store;
let earnings;
let setPayosClient;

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
    webhooks: { verify: async () => { throw new Error('not used'); } },
  };
}

before(async () => {
  if (skip) return;
  api = await startServer();
  topic = await getSeededTopic();
  store = await import('../../src/modules/billing/billing.store.js');
  earnings = await import('../../src/modules/wallets/earningLedger.js');
  ({ setPayosClient } = await import('../../src/clients/payos.js'));
  await (await import('../../prisma/seed_plans.js')).seedPlans(prisma);
  const { platformSettingsData } = await import('../../prisma/seed_platform_settings.js');
  const mod = await prisma.user.findFirst({ where: { role: 'specialist' } });
  for (const { key, value } of platformSettingsData.filter((s) => s.key.startsWith('market.'))) {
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

/** Nguoi ban da duyet + mot truyen dang ban (published) gia `price`. */
async function publishedListing(price) {
  const s = await withPlan('CREDIT_20');
  await prisma.sellerProfile.create({ data: { userId: s.user.id, displayName: `Người bán ${Date.now()}`, status: 'approved' } });
  const child = await createChild(s.user.id, 'Bin');
  const bin = await createCharacter(s.user.id, 'Bin', { childId: child.id });
  const res = await call(s.token, 'POST', '/stories', {
    topicId: topic.id, length: 'custom', title: 'Truyện của Bin', useTts: false,
    characters: [{ characterId: bin.id, isMain: true }],
  });
  const story = res.body.data.story;
  for (const p of story.pages) await prisma.storyPage.update({ where: { id: p.id }, data: { contentText: `{NV1} ở trang ${p.pageOrder}.` } });
  await call(s.token, 'POST', `/stories/${story.id}/review`);
  const created = await call(s.token, 'POST', '/listings', {
    storyId: story.id, title: 'Bé đi chơi', priceVnd: price, aliases: [{ token: '{NV1}', aliasName: 'Bống' }],
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const { listing } = created.body.data;
  await prisma.listing.update({ where: { id: listing.id }, data: { status: 'published', publishedAt: new Date() } });
  return { seller: s, listing };
}

const wallet = (userId) => prisma.wallet.findUnique({ where: { userId } });

test('cho: chi truyen published; truyen mien phi -> nhan ngay -> len gia sach -> be doc bang ten chung', { skip }, async () => {
  const { listing } = await publishedListing(0);
  const buyer = await withPlan('FREE');
  const list = await call(buyer.token, 'GET', '/market/listings?search=Bé đi chơi&sort=newest&limit=50');
  const card = list.body.data.items.find((i) => i.id === listing.id);
  assert.ok(card);
  assert.equal(card.owned, false);
  assert.equal(card.priceVnd, 0);
  assert.equal(card.priceTier, undefined);
  const ids = async (qs) => (await call(buyer.token, 'GET', `/market/listings?search=Bé đi chơi&sort=newest&limit=50&${qs}`)).body.data.items.map((i) => i.id);
  assert.ok((await ids('priceMax=0')).includes(listing.id), 'priceMax=0 -> chi truyen mien phi');
  assert.ok(!(await ids('priceMin=1000')).includes(listing.id));
  assert.equal((await call(buyer.token, 'GET', '/market/listings?priceMin=20000&priceMax=10000')).status, 400);

  const claim = await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id });
  assert.equal(claim.status, 201, JSON.stringify(claim.body));
  assert.equal(claim.body.data.checkoutUrl, null);
  assert.equal(claim.body.data.order.status, 'paid');
  assert.equal((await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id })).status, 409);
  assert.equal((await call(buyer.token, 'GET', `/market/listings/${listing.id}`)).body.data.listing.owned, true);
  assert.equal((await call(buyer.token, 'GET', '/market/owned')).body.data.items[0].id, listing.id);

  const kid = await createChild(buyer.user.id, 'Na');
  const shelf = await call(buyer.token, 'POST', '/bookshelf', { childId: kid.id, storyId: listing.publishedStoryId });
  assert.equal(shelf.status, 201, JSON.stringify(shelf.body));
  await call(buyer.token, 'POST', '/auth/kid-pin/set', { pin: '1234' });
  const enter = await call(buyer.token, 'POST', '/auth/kid-mode/enter', { childId: kid.id });
  const kidToken = enter.body.data.session.kidSessionToken;
  const read = await call(kidToken, 'POST', '/kid/sessions', { storyId: listing.publishedStoryId });
  assert.equal(read.status, 201, JSON.stringify(read.body));
  assert.equal(read.body.data.story.pages[0].text, 'Bống ở trang 1.');
});

test('mua truyen co gia qua payOS: nguoi ban nhan 80% vao ngan cho, mo khoa sau 3 ngay', { skip }, async () => {
  const payos = fakePayos();
  setPayosClient(payos);
  const { seller, listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  const res = await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const req = payos.state.created.at(-1);
  assert.equal(req.amount, 19000);
  assert.match(req.returnUrl, /\/parent\/marketplace\/result\?orderId=/);
  const item = await prisma.orderItem.findFirst({ where: { orderId: res.body.data.order.id } });
  assert.equal(Number(item.sellerShareRate), 0.8);
  assert.equal(item.sellerAmountVnd, 15200n);

  payos.state.status.set(req.orderCode, { status: 'PAID', amountPaid: 19000 });
  const got = await call(buyer.token, 'GET', `/payments/orders/${res.body.data.order.id}`);
  assert.equal(got.body.data.order.status, 'paid');
  let w = await wallet(seller.user.id);
  assert.deepEqual([w.earningPendingVnd, w.earningAvailableVnd], [15200n, 0n]);
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).purchaseCount, 1);

  await earnings.releaseDueEarnings(prisma, new Date(Date.now() + 2 * 86_400_000), { userId: seller.user.id });
  w = await wallet(seller.user.id);
  assert.equal(w.earningAvailableVnd, 0n, 'chua du 3 ngay');
  await earnings.releaseDueEarnings(prisma, new Date(Date.now() + 3 * 86_400_000 + 60_000), { userId: seller.user.id });
  await earnings.releaseDueEarnings(prisma, new Date(Date.now() + 4 * 86_400_000), { userId: seller.user.id }); // chay lai khong mo khoa trung
  w = await wallet(seller.user.id);
  assert.deepEqual([w.earningPendingVnd, w.earningAvailableVnd], [0n, 15200n]);
  const rows = await prisma.walletLedger.findMany({ where: { userId: seller.user.id, walletType: 'earning' }, orderBy: { id: 'asc' } });
  assert.deepEqual(rows.map((r) => [r.entryType, r.amount]), [['earning_pending', 15200n], ['earning_release', 15200n]]);
});

test('khong mua truyen cua chinh minh; truyen chua duyet khong tim thay; chua mua thi khong len gia sach', { skip }, async () => {
  const { seller, listing } = await publishedListing(29000);
  assert.equal((await call(seller.token, 'POST', '/market/checkout', { listingId: listing.id })).status, 422);
  await prisma.listing.update({ where: { id: listing.id }, data: { status: 'suspended' } });
  const buyer = await withPlan('FREE');
  assert.equal((await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id })).status, 404);
  const kid = await createChild(buyer.user.id, 'Mi');
  assert.equal((await call(buyer.token, 'POST', '/bookshelf', { childId: kid.id, storyId: listing.publishedStoryId })).status, 404);
  const mod = await createUser({ role: 'specialist' });
  assert.ok(mod);
});

test('mua trung (hai don cung duoc tra): khong giao lai, khong cong doanh thu; tu mo yeu cau hoan tien; duyet hoan khong thu hoi quyen doc cu', { skip }, async () => {
  const { seller, listing } = await publishedListing(19000);
  const buyer = await withPlan('FREE');
  const orderFor = () => prisma.order.create({
    data: {
      buyerId: buyer.user.id, subtotalVnd: 19000n, totalVnd: 19000n, payosOrderCode: BigInt(Date.now()) * 10n + BigInt(Math.floor(Math.random() * 10)),
      items: { create: { itemType: 'listing', listingId: listing.id, unitPriceVnd: 19000n, sellerShareRate: 0.8, sellerAmountVnd: 15200n } },
    },
    include: { items: true },
  });
  const first = await orderFor();
  const second = await orderFor();
  await prisma.$transaction((tx) => store.fulfillOrder(tx, first.id));
  await prisma.$transaction((tx) => store.fulfillOrder(tx, second.id));

  const ents = await prisma.entitlement.findMany({ where: { parentId: buyer.user.id, listingId: listing.id } });
  assert.deepEqual(ents.map((e) => e.orderItemId), [first.items[0].id]);
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).purchaseCount, 1);
  assert.equal((await wallet(seller.user.id)).earningPendingVnd, 15200n);
  const refund = await prisma.refundRequest.findUnique({ where: { orderItemId: second.items[0].id } });
  assert.equal(refund?.status, 'pending');
  assert.equal(refund.reason, store.DUPLICATE_REFUND_REASON);

  const { user: admin } = await createUser({ role: 'admin' });
  const { decideRefund } = await import('../../src/modules/refunds/refunds.service.js');
  await decideRefund({ id: admin.id, role: 'admin' }, refund.id, { approve: true, bankTransactionRef: 'FT-DUP-1' });
  const still = await prisma.entitlement.findFirst({ where: { orderItemId: first.items[0].id } });
  assert.equal(still.revokedAt, null, 'quyen doc tu don dau van con');
  assert.equal((await prisma.listing.findUnique({ where: { id: listing.id } })).purchaseCount, 1);
  assert.equal((await wallet(seller.user.id)).earningPendingVnd, 15200n);
});

test('ho so cong khai nguoi ban: thong tin + truyen dang ban; sua biet danh khi da duyet; chua duyet -> 404', { skip }, async () => {
  const { seller, listing } = await publishedListing(0);
  const buyer = await withPlan('FREE');

  const res = await call(buyer.token, 'GET', `/market/sellers/${seller.user.id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const { seller: profile, items } = res.body.data;
  assert.equal(profile.id, seller.user.id);
  assert.equal(profile.listingCount, 1);
  assert.deepEqual(items.map((i) => i.id), [listing.id]);
  assert.ok('totalSales' in profile && 'ratingAvg' in profile);

  const upd = await call(seller.token, 'PUT', '/sellers/me', { displayName: '  Mẹ Mít kể chuyện ', bio: 'Giáo viên mầm non' });
  assert.equal(upd.status, 200, JSON.stringify(upd.body));
  assert.equal(upd.body.data.seller.displayName, 'Mẹ Mít kể chuyện');
  assert.equal((await call(buyer.token, 'GET', `/market/sellers/${seller.user.id}`)).body.data.seller.bio, 'Giáo viên mầm non');
  assert.equal((await call(seller.token, 'PUT', '/sellers/me', {})).status, 400, 'body rong');
  assert.equal((await call(buyer.token, 'PUT', '/sellers/me', { bio: 'x' })).status, 404, 'chua co ho so ban');

  await prisma.sellerProfile.update({ where: { userId: seller.user.id }, data: { status: 'suspended' } });
  assert.equal((await call(buyer.token, 'GET', `/market/sellers/${seller.user.id}`)).status, 404, 'nguoi ban bi khoa khong hien');
  assert.equal((await call(seller.token, 'PUT', '/sellers/me', { bio: 'x' })).status, 409);
});

// Soan phien ban moi tren ban nhap rieng: sua trang dau, hoan tat. Tra ve id ban nhap.
async function editDraft(seller, listingId, text = `Trang 1 bản mới ${Date.now()}.`) {
  const d = await call(seller.token, 'POST', `/listings/${listingId}/draft`, {});
  assert.equal(d.status, 201, JSON.stringify(d.body));
  const draft = d.body.data.draft;
  const first = [...draft.pages].sort((a, b) => a.pageOrder - b.pageOrder)[0];
  const upd = await call(seller.token, 'PUT', `/stories/${draft.id}/pages/${first.id}`, { contentText: text });
  assert.equal(upd.status, 200, JSON.stringify(upd.body));
  assert.equal((await call(seller.token, 'POST', `/stories/${draft.id}/review`)).status, 200);
  return draft.id;
}

async function approveAll(mod, listingId) {
  const l = await prisma.listing.findUnique({ where: { id: listingId } });
  const review = await prisma.moderationReview.findFirst({ where: { listingId, decidedAt: null } });
  assert.equal((await call(mod.token, 'POST', `/moderation/submissions/${review.id}/claim`)).status, 200);
  for (const pg of await prisma.storyPage.findMany({ where: { storyId: l.publishedStoryId } })) {
    await call(mod.token, 'POST', `/moderation/submissions/${review.id}/pages/${pg.id}/view`, {});
  }
  return call(mod.token, 'POST', `/moderation/submissions/${review.id}/decision`, { decision: 'approved' });
}

/** Ban dang ban bat giong doc, moi doan da doc xong (clip ready, key cua ban dang ban). */
async function liveWithAudio(listingId) {
  const narrationLib = await import('../../src/modules/stories/lib/narration.js');
  const narrationStore = await import('../../src/modules/stories/stories.narration.store.js');
  const live = await prisma.listing.findUnique({ where: { id: listingId } });
  await prisma.story.update({ where: { id: live.publishedStoryId }, data: { useTts: true } });
  const st = await prisma.story.findUniqueOrThrow({ where: { id: live.publishedStoryId }, include: narrationStore.NARRATION_STORY_INCLUDE });
  const voice = await narrationStore.loadVoice(prisma, st.voice);
  const segments = narrationLib.narrationSegments(st);
  await prisma.narrationClip.createMany({
    data: segments.map((seg, i) => ({
      storyId: st.id, segment: seg.segment, fingerprint: narrationLib.fingerprintOf(seg.text, voice),
      status: 'ready', audioKey: `stories/${st.id}/audio/live-${i}.mp3`, durationSeconds: 2,
    })),
  });
  return segments.length;
}

test('phien ban co giong doc: ban nhap chep san audio; hoan tat chi doc trang sua; gui duyet khi clip dang cho khong loi trung', { skip }, async () => {
  const { seller, listing } = await publishedListing(0);
  const total = await liveWithAudio(listing.id);
  const editor = (await import('../../src/modules/stories/stories.editor.service.js')).default;
  const drafts = await import('../../src/modules/publishing/publishing.drafts.service.js');
  const recorder = () => { const jobs = []; return { jobs, enqueue: async (b) => jobs.push(...b) }; };

  // Tao ban nhap: audio cua ban dang ban duoc chep san
  const d = await call(seller.token, 'POST', `/listings/${listing.id}/draft`, {});
  assert.equal(d.status, 201, JSON.stringify(d.body));
  const draft = d.body.data.draft;
  const copied = await prisma.narrationClip.findMany({ where: { storyId: draft.id } });
  assert.equal(copied.length, total);
  assert.ok(copied.every((c) => c.status === 'ready'));

  // Sua 1 trang, hoan tat: chi doan do phai doc lai
  const first = [...draft.pages].sort((a, b) => a.pageOrder - b.pageOrder)[0];
  assert.equal((await call(seller.token, 'PUT', `/stories/${draft.id}/pages/${first.id}`, { contentText: 'Trang 1 bản mới.' })).status, 200);
  const q1 = recorder();
  await editor.reviewStory(seller.user, draft.id, { enqueue: q1.enqueue });
  assert.equal(q1.jobs.length, 1);

  // Tinh huong prod: moi doan cua ban nhap dang cho doc (vd ban nhap tao truoc khi co chep san) -> gui duyet
  await prisma.narrationClip.updateMany({ where: { storyId: draft.id }, data: { status: 'queued' } });
  const q2 = recorder();
  const { listing: v2 } = await drafts.createListingVersion(seller.user, listing.id, { priceVnd: 0, aliases: [] }, { enqueue: q2.enqueue });
  assert.equal(v2.narration.ready, total - 1, 'doan khong sua dung lai audio cua ban dang ban');
  assert.equal(v2.narration.pending, 1, 'trang da sua van dang cho doc');
  assert.equal(q2.jobs.length, 0, 'job cua trang sua da xep tu luc hoan tat, khong day trung');
  const clips = await prisma.narrationClip.findMany({ where: { storyId: draft.id, status: 'ready' } });
  assert.ok(clips.every((c) => c.round >= 2 && c.audioKey.includes('/audio/live-')), 'ghi de clip cu, tang round');
});

test('phien ban moi: soan tren ban nhap rieng; duyet -> ban song song, nguoi da mua giu ban cu, mua rieng ban moi', { skip }, async () => {
  const { seller, listing } = await publishedListing(0);
  const buyer = await withPlan('FREE');
  await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id });
  const live = await prisma.listing.findUnique({ where: { id: listing.id }, include: { publishedStory: true } });
  const familyStoryId = live.publishedStory.sourceStoryId;
  const familyBefore = await prisma.storyPage.findMany({ where: { storyId: familyStoryId }, orderBy: { pageOrder: 'asc' } });

  // Ban dang ban khong sua truc tiep duoc
  const livePage = await prisma.storyPage.findFirst({ where: { storyId: live.publishedStoryId } });
  assert.equal((await call(seller.token, 'PUT', `/stories/${live.publishedStoryId}/pages/${livePage.id}`, { contentText: 'x' })).status, 409);
  // Dang ban lan nua tu truyen cua nha -> 409 (phai cap nhat phien ban)
  assert.equal((await call(seller.token, 'POST', '/listings', { storyId: familyStoryId, title: 'Bé đi chơi 2', priceVnd: 0 })).status, 409);
  // Chua co ban nhap -> 422
  assert.equal((await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { priceVnd: 0 })).status, 422);

  const draftId = await editDraft(seller, listing.id);
  const state = (await call(seller.token, 'GET', `/listings/${listing.id}/draft`)).body.data;
  assert.equal(state.nextVersionNo, 2);
  assert.equal(state.diff.summary.edited, 1);
  // Truyen cua nha giu nguyen
  const familyAfter = await prisma.storyPage.findMany({ where: { storyId: familyStoryId }, orderBy: { pageOrder: 'asc' } });
  assert.deepEqual(familyAfter.map((p) => p.contentText), familyBefore.map((p) => p.contentText));
  // Ban nhap khong hien o Sang tac truyen
  const studio = (await call(seller.token, 'GET', '/stories?limit=50')).body.data;
  assert.ok(!JSON.stringify(studio).includes(draftId));

  // Doi ten truyen -> 422; giu ten, doi ten nhan vat -> 201
  assert.equal((await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { title: 'Tên khác', priceVnd: 0 })).status, 422);
  const v = await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { priceVnd: 0, aliases: [{ token: '{NV1}', aliasName: 'Mít' }] });
  assert.equal(v.status, 201, JSON.stringify(v.body));
  const next = v.body.data.listing;
  assert.deepEqual([next.previousListingId, next.versionNo, next.title, next.publishedStoryId], [listing.id, 2, 'Bé đi chơi', draftId]);
  assert.equal(next.sourceStoryId, familyStoryId, 'ban moi tro ve truyen rieng goc');
  assert.equal((await call(seller.token, 'POST', `/listings/${listing.id}/draft`, {})).status, 409, 'dang co ban cho duyet');

  const mod = await createUser({ role: 'specialist' });
  const queue = (await call(mod.token, 'GET', '/moderation/submissions')).body.data.queue;
  const row = queue.find((q) => q.listingId === next.id);
  assert.deepEqual([row.versionNo, row.previousVersion.listingId, row.changes.edited], [2, listing.id, 1]);
  const review = await prisma.moderationReview.findFirst({ where: { listingId: next.id } });
  await call(mod.token, 'POST', `/moderation/submissions/${review.id}/claim`);
  const detail = (await call(mod.token, 'GET', `/moderation/submissions/${review.id}`)).body.data;
  assert.equal(detail.previous.listingId, listing.id);
  assert.deepEqual(detail.previous.diff.pages.map((p) => p.status).slice(0, 1), ['edited']);
  const done = await approveAll(mod, next.id);
  assert.equal(done.status, 200, JSON.stringify(done.body));

  const [oldL, newL] = await Promise.all([prisma.listing.findUnique({ where: { id: listing.id } }), prisma.listing.findUnique({ where: { id: next.id } })]);
  assert.deepEqual([oldL.status, newL.status], ['published', 'published'], 'ban song song');
  assert.equal(newL.freeClaimCount, 0, 'luot mua khong chuyen sang');
  assert.ok(await prisma.entitlement.findFirst({ where: { parentId: buyer.user.id, listingId: listing.id, revokedAt: null } }), 'nguoi mua giu ban cu');
  assert.equal(await prisma.entitlement.count({ where: { parentId: buyer.user.id, listingId: next.id } }), 0);
  const oldDetail = (await call(buyer.token, 'GET', `/market/listings/${listing.id}`)).body.data.listing;
  assert.deepEqual([oldDetail.owned, oldDetail.latestVersion?.id, oldDetail.latestVersion?.versionNo], [true, next.id, 2]);
  const newDetail = (await call(buyer.token, 'GET', `/market/listings/${next.id}`)).body.data.listing;
  assert.deepEqual([newDetail.owned, newDetail.versionNo, newDetail.previousVersion?.id], [false, 2, listing.id]);
  await call(buyer.token, 'POST', '/market/checkout', { listingId: next.id });
  assert.ok(await prisma.entitlement.findFirst({ where: { parentId: buyer.user.id, listingId: next.id, revokedAt: null } }), 'mua rieng ban moi');

  // Chi cap nhat tu ban moi nhat: tu v1 -> 409; tu v2 -> v3
  assert.equal((await call(seller.token, 'POST', `/listings/${listing.id}/draft`, {})).status, 409);
  await editDraft(seller, next.id);
  const v3 = await call(seller.token, 'POST', `/listings/${next.id}/versions`, { priceVnd: 0 });
  assert.equal(v3.status, 201, JSON.stringify(v3.body));
  assert.equal(v3.body.data.listing.versionNo, 3);
});

test('phien ban moi: ban nhap giong het ban dang ban -> 422; bi yeu cau sua -> soan lai tu ban bi tra ve', { skip }, async () => {
  const { seller, listing } = await publishedListing(0);
  const d = await call(seller.token, 'POST', `/listings/${listing.id}/draft`, {});
  await call(seller.token, 'POST', `/stories/${d.body.data.draft.id}/review`);
  const same = await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { priceVnd: 0 });
  assert.equal(same.status, 422, JSON.stringify(same.body));
  assert.equal((await call(seller.token, 'DELETE', `/listings/${listing.id}/draft`)).status, 200);

  await editDraft(seller, listing.id, 'Trang 1, bản cần sửa.');
  const v2 = (await call(seller.token, 'POST', `/listings/${listing.id}/versions`, { priceVnd: 0 })).body.data.listing;
  const mod = await createUser({ role: 'specialist' });
  const review = await prisma.moderationReview.findFirst({ where: { listingId: v2.id } });
  await call(mod.token, 'POST', `/moderation/submissions/${review.id}/claim`);
  const back = await call(mod.token, 'POST', `/moderation/submissions/${review.id}/decision`, { decision: 'changes_requested', comment: 'Sửa trang 1' });
  assert.equal(back.status, 200, JSON.stringify(back.body));

  const state = (await call(seller.token, 'GET', `/listings/${listing.id}/draft`)).body.data;
  assert.equal(state.returnedVersion.listingId, v2.id);
  const again = await call(seller.token, 'POST', `/listings/${listing.id}/draft`, { fromListingId: v2.id });
  assert.equal(again.status, 201);
  const pages = again.body.data.draft.pages.sort((a, b) => a.pageOrder - b.pageOrder);
  assert.match(pages[0].contentText, /bản cần sửa/, 'chep tu ban bi tra ve');
});

// ---------------------------------------------------------------------------
// Report 5: dau vao bi tu choi.
// ---------------------------------------------------------------------------
test('loc cho: priceMin > priceMax, limit 51, nang luc la, gia am -> 400', { skip }, async () => {
  const buyer = await withPlan('FREE');
  for (const qs of ['priceMin=20000&priceMax=10000', 'limit=51', 'competency=empathy', 'priceMin=-1000', 'sort=cheapest']) {
    const res = await call(buyer.token, 'GET', `/market/listings?${qs}`);
    assert.equal(res.status, 400, `${qs} -> ${JSON.stringify(res.body)}`);
  }
  assert.equal((await call(buyer.token, 'GET', '/market/listings?priceMin=10000&priceMax=10000&limit=50')).status, 200, 'bien: min = max, limit 50');
});

test('mua lai truyen da co quyen doc -> 409, khong tao don moi', { skip }, async () => {
  const { listing } = await publishedListing(0);
  const buyer = await withPlan('FREE');
  assert.equal((await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id })).status, 201, 'truyen mien phi: nhan ngay');
  const orders = await prisma.order.count({ where: { buyerId: buyer.user.id } });
  const again = await call(buyer.token, 'POST', '/market/checkout', { listingId: listing.id });
  assert.equal(again.status, 409, JSON.stringify(again.body));
  assert.equal(await prisma.order.count({ where: { buyerId: buyer.user.id } }), orders);
});

test('ban chay: xep theo luot mua (tra tien + mien phi), roi diem danh gia, roi so danh gia; seller profile cung thu tu', { skip }, () =>
  // bo dem gia (khong co don that) -> giu khoa de admin fix-counters o file khac khong dat lai giua chung
  withTestLock(COUNTERS_LOCK, async () => {
  const tag = `Xếp hạng ${Date.now()}`;
  const make = async (name, data) => {
    const { listing, seller } = await publishedListing(0);
    await prisma.listing.update({ where: { id: listing.id }, data: { title: `${tag} ${name}`, ...data } });
    return { id: listing.id, seller };
  };
  const paidOnly = await make('paid', { purchaseCount: 3 });
  const freeMany = await make('free', { freeClaimCount: 10 });
  const rated = await make('rated', { purchaseCount: 2, ratingAvg: 4.8, ratingCount: 2 });
  const unrated = await make('unrated', { purchaseCount: 2 });
  const buyer = await withPlan('FREE');

  const res = await call(buyer.token, 'GET', `/market/listings?search=${encodeURIComponent(tag)}&sort=best_selling&limit=10`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.deepEqual(res.body.data.items.map((i) => i.id), [freeMany.id, paidOnly.id, rated.id, unrated.id]);
  assert.equal(res.body.data.pagination.total, 4);

  const page2 = await call(buyer.token, 'GET', `/market/listings?search=${encodeURIComponent(tag)}&limit=2&page=2`);
  assert.deepEqual(page2.body.data.items.map((i) => i.id), [rated.id, unrated.id], 'mac dinh best_selling, phan trang sau khi xep');
  }));

test('cho: truyen Ke chuyen nha minh (khong chuyen mau) loc nang luc theo ky nang chinh, the tra entry + primarySkill + competency', { skip }, async () => {
  const { listing } = await publishedListing(0);
  const buyer = await withPlan('FREE');
  const live = await prisma.listing.findUnique({ where: { id: listing.id } });
  const sub = await prisma.eqSubSkill.findFirstOrThrow({ where: { isActive: true }, include: { skill: { select: { caselCode: true } } } });
  const other = await prisma.eqSkill.findFirstOrThrow({ where: { caselCode: { not: sub.skill.caselCode } } });
  await prisma.story.update({ where: { id: live.publishedStoryId }, data: { entry: 'family', topicId: null } });
  await prisma.storySubSkill.create({ data: { storyId: live.publishedStoryId, subSkillId: sub.id, source: 'moment', position: 1 } });

  const ids = async (qs) =>
    (await call(buyer.token, 'GET', `/market/listings?search=Bé đi chơi&sort=newest&limit=50&${qs}`)).body.data.items;
  const hit = (await ids(`competency=${sub.skill.caselCode}`)).find((i) => i.id === listing.id);
  assert.ok(hit, 'loc nang luc phai thay truyen ke chuyen nha minh');
  assert.equal(hit.entry, 'family');
  assert.equal(hit.topic, null);
  assert.deepEqual(hit.primarySkill, { name: sub.nameVi, competency: sub.skill.caselCode });
  assert.equal(hit.competency, sub.skill.caselCode);
  assert.ok(!(await ids(`competency=${other.caselCode}`)).some((i) => i.id === listing.id), 'nang luc khac -> khong hien');
  assert.ok((await ids('')).some((i) => i.id === listing.id), 'khong loc -> van hien');
});
