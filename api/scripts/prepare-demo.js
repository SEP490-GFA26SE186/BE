/**
 * Chuan bi du lieu cho Demo Scenarios (Report 5) tren moi truong dang chay that (prod / staging).
 * Khac seed_demo.js (chi dev, tao du lieu tu dau): script nay CHI bo sung cho du dieu kien, khong xoa,
 * khong sua du lieu cua nguoi dung that, va moi thao tac tien di qua dung ham nghiep vu (fulfillOrder,
 * releaseDueEarnings, expireCredit) nen so cai / so du / thong ke van khop nhau.
 *
 *   node scripts/prepare-demo.js                  # chi in hien trang + viec se lam (dry run)
 *   node scripts/prepare-demo.js --apply          # ghi that (dev / staging)
 *   node scripts/prepare-demo.js --apply --prod   # ghi that khi NODE_ENV=production
 *   --target=100000   so du "rut duoc" toi thieu cua nguoi ban sau khi chay (mac dinh 100.000d)
 *
 * Trong Docker (tren VM): docker compose exec api node scripts/prepare-demo.js
 * Truoc khi --apply tren prod: backup DB (pg_dump). wallet_ledger chi ghi them, khong xoa duoc.
 *
 * Viec lam (chay lai nhieu lan van an toan — buoc nao da dat thi bo qua):
 *  1. Cai dat cho truyen ve mac dinh cua kich ban: chia 80%, giu 3 ngay, hoan 3 ngay, rut toi thieu 50.000d
 *     (ghi admin_audit_logs nhu Admin sua tay).
 *  2. Tai khoan demo: nguoi mua live (DS-03a), phu huynh het credit + be Na (DS-01b).
 *  3. Nguoi ban demo co >= target "rut duoc": tao don mua tu cac tai khoan "don mau", thanh toan lui ve qua
 *     han giu (fulfillOrder voi now = qua khu), roi mo khoa doanh thu (releaseDueEarnings). Cac don nay khong
 *     qua payOS nen trang Doi soat cua Admin se bao "da tra nhung khong co webhook" — dung, khong che.
 *  4. Ke sach cua be Bin co >= 3 truyen chua doc luot dau (DS-04a).
 *  5. Bao cao: yeu cau rut dang treo, goi cua nguoi ban, don cho duyet (DS-02a) — viec phai lam tay.
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { ensureFreeSubscription, fulfillOrder, loadMarketSettings } from '../src/modules/billing/billing.store.js';
import { expireCredit } from '../src/modules/wallets/creditLedger.js';
import { releaseDueEarnings } from '../src/modules/wallets/earningLedger.js';
import { loadReadiness } from '../src/modules/stories/stories.narration.store.js';
import { settingError } from '../src/modules/admin/lib/settingsRegistry.js';
import { FREE_PLAN_CODE, newOrderCode } from '../src/modules/billing/lib/billing.js';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const isProd = (process.env.NODE_ENV || 'development') === 'production';
if (apply && isProd && !args.includes('--prod')) {
  console.error('NODE_ENV=production: them --prod de xac nhan ghi that (nho backup DB truoc).');
  process.exit(1);
}
const TARGET_AVAILABLE = Number(args.find((a) => a.startsWith('--target='))?.split('=')[1] ?? 100_000);

const DAY_MS = 86_400_000;
const TX = { timeout: 30000 };
const PASSWORD = '123456';
const KID_PIN = '1234';

const ADMIN_EMAIL = 'admin@storyweaver.vn';
const SELLER_EMAIL = 'me.lanhuong@storyweaver.vn';
const SELLER_CHILD = 'Bin';
const SETTINGS = {
  'market.seller_share_rate': 0.8,
  'market.earning_hold_days': 3,
  'market.refund_window_days': 3,
  'market.min_withdrawal_vnd': 50_000,
};
const LIVE_BUYER = { email: 'nguoimua.demo@storyweaver.vn', username: 'nguoimua_demo', fullName: 'Phụ huynh mua truyện (demo)' };
const NO_CREDIT = { email: 'hetcredit.demo@storyweaver.vn', username: 'hetcredit_demo', fullName: 'Phụ huynh gói Miễn phí (demo)' };
const NO_CREDIT_CHILD = { name: 'Na', birthDate: '2020-09-01', appearance: 'Bé gái 6 tuổi, tóc buộc hai bên, váy vàng' };
// Tai khoan chi dung de tao don mua lui ngay (doanh thu da qua han giu). Toi da 5.
const orderBuyer = (n) => ({ email: `donmau${n}.demo@storyweaver.vn`, username: `donmau${n}_demo`, fullName: `Đơn mẫu ${n} (demo)` });
const MAX_ORDER_BUYERS = 5;
const MIN_UNPLAYED = 3;

const prisma = new PrismaClient({ log: ['error'] });
const todo = [];
const warn = [];
const step = (msg) => console.log(`${apply ? '  +' : '  ~'} ${msg}`);
const vnd = (v) => `${Number(v).toLocaleString('vi-VN')}đ`;

async function upsertDemoParent(u, hashes) {
  const existing = await prisma.user.findUnique({ where: { email: u.email } });
  if (existing && existing.role !== 'parent') throw new Error(`${u.email} da ton tai nhung khong phai phu huynh`);
  if (!apply) {
    if (!existing) step(`tao tai khoan ${u.email}`);
    return existing;
  }
  const data = {
    role: 'parent', username: u.username, fullName: u.fullName, passwordHash: hashes.password,
    kidExitPinHash: hashes.pin, emailVerifiedAt: existing?.emailVerifiedAt ?? new Date(), isActive: true, deletedAt: null,
  };
  const user = await prisma.user.upsert({ where: { email: u.email }, update: data, create: { email: u.email, ...data } });
  await prisma.wallet.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id } });
  await prisma.$transaction((tx) => ensureFreeSubscription(tx, user.id), TX);
  if (!existing) step(`tao tai khoan ${u.email}`);
  return user;
}

// 1. Cai dat ------------------------------------------------------------------
async function ensureSettings(admin) {
  console.log('\n[1] Cai dat cho truyen');
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: Object.keys(SETTINGS) } } });
  const current = Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
  // Dat theo thu tu tranh vi pham rang buoc cheo (hoan <= giu): giu truoc khi tang, hoan truoc khi giam giu.
  const order = SETTINGS['market.earning_hold_days'] >= (current['market.earning_hold_days'] ?? 0)
    ? ['market.earning_hold_days', 'market.refund_window_days', 'market.seller_share_rate', 'market.min_withdrawal_vnd']
    : ['market.refund_window_days', 'market.earning_hold_days', 'market.seller_share_rate', 'market.min_withdrawal_vnd'];
  const merged = { ...current };
  for (const key of order) {
    const value = SETTINGS[key];
    if (merged[key] === value) {
      console.log(`  = ${key} = ${value}`);
      continue;
    }
    const error = settingError(key, value, merged);
    if (error) throw new Error(`${key}: ${error}`);
    step(`${key}: ${merged[key] ?? '(chua co)'} -> ${value}`);
    if (apply) {
      await prisma.$transaction(async (tx) => {
        await tx.platformSetting.upsert({ where: { key }, create: { key, value, updatedBy: admin.id }, update: { value, updatedBy: admin.id } });
        await tx.adminAuditLog.create({
          data: { actorId: admin.id, action: 'setting.update', targetType: 'platform_setting', beforeState: { key, value: merged[key] ?? null }, afterState: { key, value, via: 'scripts/prepare-demo.js' } },
        });
      }, TX);
    }
    merged[key] = value;
  }
}

// 2. Phu huynh het credit (DS-01b) ---------------------------------------------
async function ensureNoCreditParent(hashes) {
  console.log('\n[2] Tai khoan demo');
  const live = await upsertDemoParent(LIVE_BUYER, hashes);
  const user = await upsertDemoParent(NO_CREDIT, hashes);
  if (!user) {
    step(`${NO_CREDIT.email}: them be ${NO_CREDIT_CHILD.name}, dua credit ve 0`);
    return live;
  }
  let child = await prisma.childProfile.findFirst({ where: { parentId: user.id, name: NO_CREDIT_CHILD.name, deletedAt: null } });
  if (!child) {
    step(`${NO_CREDIT.email}: them be ${NO_CREDIT_CHILD.name} + nhan vat dai dien`);
    if (apply) {
      child = await prisma.childProfile.create({ data: { parentId: user.id, name: NO_CREDIT_CHILD.name, birthDate: new Date(NO_CREDIT_CHILD.birthDate) } });
      await prisma.character.create({ data: { parentId: user.id, childId: child.id, name: NO_CREDIT_CHILD.name, appearance: NO_CREDIT_CHILD.appearance } });
    }
  }
  const wallet = await prisma.wallet.findUnique({ where: { userId: user.id } });
  const balance = Number(wallet?.creditBalance ?? 0);
  if (balance > 0) {
    step(`${NO_CREDIT.email}: credit ${balance} -> 0 (credit_expire)`);
    if (apply) {
      const day = new Date().toISOString().slice(0, 10);
      await prisma.$transaction((tx) => expireCredit(tx, { userId: user.id, key: `demo:zero:${user.id}:${day}`, refType: 'demo', refId: null }), TX);
    }
  } else {
    console.log(`  = ${NO_CREDIT.email}: credit 0`);
  }
  return live;
}

// 3. Doanh thu rut duoc cua nguoi ban (DS-03a, DS-03b) -------------------------
async function ensureSellerEarnings(seller, liveBuyer, hashes) {
  console.log(`\n[3] Doanh thu nguoi ban ${SELLER_EMAIL} (muc tieu rut duoc >= ${vnd(TARGET_AVAILABLE)})`);
  const profile = await prisma.sellerProfile.findUnique({ where: { userId: seller.id } });
  if (profile?.status !== 'approved') {
    warn.push(`${SELLER_EMAIL} chua la nguoi ban da duyet -> bo qua buoc 3 (DS-02, DS-03 khong chay duoc).`);
    return;
  }
  if (!profile.bankAccountNumber) warn.push('Nguoi ban chua khai tai khoan ngan hang (DS-03a can).');
  else if (profile.bankUpdatedAt && Date.now() - profile.bankUpdatedAt < DAY_MS) {
    warn.push('Tai khoan ngan hang cua nguoi ban vua doi < 24 gio -> DS-03a se bi chan. Doi qua 24 gio roi moi demo.');
  }
  const open = await prisma.withdrawalRequest.findMany({ where: { sellerId: seller.id, status: { in: ['requested', 'processing'] } } });
  for (const w of open) {
    todo.push(`Admin xu ly yeu cau rut ${vnd(w.amountVnd)} dang treo tu ${w.createdAt.toISOString().slice(0, 10)} (Mark paid neu da chuyen, khong thi Reject) — neu khong, DS-03a bi chan "dang co yeu cau chua xu ly".`);
  }

  const wallet = await prisma.wallet.findUnique({ where: { userId: seller.id } });
  let available = Number(wallet?.earningAvailableVnd ?? 0);
  console.log(`  hien co: rut duoc ${vnd(available)}, dang giu ${vnd(wallet?.earningPendingVnd ?? 0)}, dang rut ${vnd(wallet?.earningLockedVnd ?? 0)}`);

  // Khoan cho giu da qua han nhung cron chua chay toi -> mo khoa luon.
  if (apply) {
    const released = await releaseDueEarnings(prisma, new Date(), { userId: seller.id });
    if (released) {
      step(`mo khoa ${released} khoan doanh thu da qua han giu`);
      available = Number((await prisma.wallet.findUnique({ where: { userId: seller.id } })).earningAvailableVnd);
    }
  }

  const listings = await prisma.listing.findMany({
    where: { sellerId: seller.id, status: 'published', priceVnd: { gt: 0n } },
    orderBy: { priceVnd: 'desc' },
  });
  if (!listings.length) {
    warn.push('Nguoi ban khong co truyen dang ban co gia -> khong tao duoc doanh thu, va DS-03a khong co truyen de mua.');
    return;
  }
  // Truyen de nguoi mua live mua o DS-03a: dat nhat ma nguoi mua live chua co.
  const liveOwned = liveBuyer
    ? new Set((await prisma.entitlement.findMany({ where: { parentId: liveBuyer.id, revokedAt: null }, select: { listingId: true } })).map((e) => e.listingId))
    : new Set();
  const forLive = listings.find((l) => !liveOwned.has(l.id));
  if (forLive) console.log(`  DS-03a: ${LIVE_BUYER.email} mua "${forLive.title}" (${vnd(forLive.priceVnd)})`);
  else warn.push(`${LIVE_BUYER.email} da so huu moi truyen dang ban cua nguoi ban -> can mot truyen moi cho DS-03a.`);
  if (available >= TARGET_AVAILABLE) {
    console.log(`  = da du (${vnd(available)})`);
    return;
  }

  const { sellerShareRate, earningHoldDays } = await loadMarketSettings(prisma).catch(() => ({
    sellerShareRate: SETTINGS['market.seller_share_rate'], earningHoldDays: SETTINGS['market.earning_hold_days'],
  }));
  // Thanh toan lui qua han giu + qua han hoan tien -> doanh thu mo khoa ngay, khong mo duoc yeu cau hoan.
  const paidAt = new Date(Date.now() - (earningHoldDays + 1) * DAY_MS);
  let planned = available;
  for (let n = 1; n <= MAX_ORDER_BUYERS && planned < TARGET_AVAILABLE; n += 1) {
    const info = orderBuyer(n);
    const buyer = await upsertDemoParent(info, hashes);
    const owned = buyer
      ? new Set((await prisma.entitlement.findMany({ where: { parentId: buyer.id, revokedAt: null }, select: { listingId: true } })).map((e) => e.listingId))
      : new Set();
    for (const l of listings) {
      if (planned >= TARGET_AVAILABLE) break;
      if (owned.has(l.id)) continue;
      const sellerAmount = BigInt(Math.floor(Number(l.priceVnd) * sellerShareRate));
      step(`${info.email} mua "${l.title}" ${vnd(l.priceVnd)} (nguoi ban +${vnd(sellerAmount)}), thanh toan ${paidAt.toISOString().slice(0, 10)}`);
      planned += Number(sellerAmount);
      if (!apply) continue;
      await prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            // DB bat don co tien phai co ma payOS. Ma nay KHONG co tren payOS -> Doi soat cua Admin liet ke don
            // vao "da tra nhung khong co webhook" (dung su that: don seed, khong qua payOS).
            buyerId: buyer.id, subtotalVnd: l.priceVnd, totalVnd: l.priceVnd, payosOrderCode: BigInt(newOrderCode(paidAt.getTime())),
            createdAt: new Date(paidAt.getTime() - 5 * 60_000),
            items: { create: { itemType: 'listing', listingId: l.id, unitPriceVnd: l.priceVnd, sellerShareRate, sellerAmountVnd: sellerAmount } },
          },
        });
        if (!(await fulfillOrder(tx, order.id, { now: paidAt }))) throw new Error(`khong giao duoc don ${order.id}`);
      }, TX);
    }
  }
  if (planned < TARGET_AVAILABLE) warn.push(`Chi dat ${vnd(planned)} < ${vnd(TARGET_AVAILABLE)}: tang MAX_ORDER_BUYERS hoac giam --target.`);
  if (apply) {
    const released = await releaseDueEarnings(prisma, new Date(), { userId: seller.id });
    const after = await prisma.wallet.findUnique({ where: { userId: seller.id } });
    step(`mo khoa ${released} khoan -> rut duoc ${vnd(after.earningAvailableVnd)}`);
  }
}

// 4. Ke sach be Bin (DS-04a) ----------------------------------------------------
async function ensureUnplayedStories(seller) {
  console.log(`\n[4] Ke sach be ${SELLER_CHILD}: >= ${MIN_UNPLAYED} truyen chua doc luot dau`);
  const child = await prisma.childProfile.findFirst({ where: { parentId: seller.id, name: SELLER_CHILD, deletedAt: null } });
  if (!child) {
    warn.push(`Khong co be ${SELLER_CHILD} cua ${SELLER_EMAIL} (DS-04a).`);
    return;
  }
  const played = new Set((await prisma.playSession.findMany({ where: { childId: child.id, isFirstPlay: true }, select: { storyId: true } })).map((p) => p.storyId));
  const shelf = await prisma.bookshelfItem.findMany({ where: { childId: child.id }, select: { storyId: true } });
  const onShelf = new Set(shelf.map((s) => s.storyId));
  let unplayed = shelf.filter((s) => !played.has(s.storyId)).length;
  console.log(`  hien co ${shelf.length} truyen tren ke, ${unplayed} chua doc`);
  if (unplayed >= MIN_UNPLAYED) return;

  const candidates = await prisma.story.findMany({
    where: { ownerId: seller.id, kind: 'private', status: 'ready', reviewedAt: { not: null }, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true },
  });
  for (const s of candidates) {
    if (unplayed >= MIN_UNPLAYED) break;
    if (onShelf.has(s.id) || played.has(s.id)) continue;
    const check = await loadReadiness(prisma, s.id);
    if (!check?.ready) continue; // cung cong "san sang cho tre" nhu POST /bookshelf
    step(`dua "${s.title}" len ke`);
    if (apply) await prisma.bookshelfItem.create({ data: { childId: child.id, storyId: s.id } });
    unplayed += 1;
  }
  if (unplayed < MIN_UNPLAYED) warn.push(`Ke sach be ${SELLER_CHILD} chi co ${unplayed} truyen chua doc: tao them truyen san sang roi chay lai.`);
}

// 5. Kiem tra con lai ------------------------------------------------------------
async function reportOthers(seller) {
  console.log('\n[5] Kiem tra khac');
  const sub = await prisma.subscription.findFirst({ where: { parentId: seller.id, status: 'active' }, include: { plan: true } });
  if (!sub || sub.plan.code === FREE_PLAN_CODE) warn.push(`${SELLER_EMAIL} dang o goi Mien phi: DS-01a can goi Gia dinh.`);
  else {
    const left = Math.floor((sub.periodEnd - Date.now()) / DAY_MS);
    console.log(`  goi ${sub.plan.code} con ${left} ngay (het ${sub.periodEnd.toISOString().slice(0, 10)})`);
    if (left < 7) todo.push(`Goi ${sub.plan.code} cua ${SELLER_EMAIL} con ${left} ngay — gia han truoc buoi demo.`);
  }
  const wallet = await prisma.wallet.findUnique({ where: { userId: seller.id } });
  console.log(`  credit ${SELLER_EMAIL}: ${wallet?.creditBalance ?? 0}`);

  const waiting = await prisma.listing.findMany({ where: { status: { in: ['submitted', 'in_review'] } }, select: { title: true, status: true, publishedStoryId: true } });
  let claimable = 0;
  for (const l of waiting) {
    const check = l.publishedStoryId ? await loadReadiness(prisma, l.publishedStoryId) : null;
    const n = check?.narration;
    const voice = !n ? '' : n.enabled ? `giong doc ${n.ready}/${n.total}` : 'khong giong doc';
    console.log(`  cho duyet: "${l.title}" (${l.status}) ${check?.ready ? 'san sang' : `CHUA san sang: ${check?.reason ?? '?'}`} ${voice}`);
    if (check?.ready) claimable += 1;
  }
  if (!claimable) todo.push('Khong co don cho duyet nao san sang cho Specialist (DS-02a): gui ban mot truyen tat giong doc truoc buoi demo.');
}

async function main() {
  console.log(`prepare-demo — ${apply ? 'GHI THAT' : 'DRY RUN (them --apply de ghi)'} — NODE_ENV=${process.env.NODE_ENV || 'development'}`);
  const [admin, seller] = await Promise.all([
    prisma.user.findUnique({ where: { email: ADMIN_EMAIL } }),
    prisma.user.findUnique({ where: { email: SELLER_EMAIL } }),
  ]);
  if (!admin || admin.role !== 'admin') throw new Error(`Khong co admin ${ADMIN_EMAIL} (chay seed truoc).`);
  if (!seller) throw new Error(`Khong co ${SELLER_EMAIL} (chay seed_demo / tao tai khoan truoc).`);
  const hashes = { password: await bcrypt.hash(PASSWORD, 10), pin: await bcrypt.hash(KID_PIN, 10) };

  await ensureSettings(admin);
  const liveBuyer = await ensureNoCreditParent(hashes);
  await ensureSellerEarnings(seller, liveBuyer, hashes);
  await ensureUnplayedStories(seller);
  await reportOthers(seller);

  console.log(`\nTai khoan demo moi (mat khau ${PASSWORD}, PIN ${KID_PIN}): ${LIVE_BUYER.email} (DS-03a), ${NO_CREDIT.email} (DS-01b)`);
  if (todo.length) console.log(`\nViec phai lam tay:\n${todo.map((t) => `  - ${t}`).join('\n')}`);
  if (warn.length) console.log(`\nCanh bao:\n${warn.map((t) => `  ! ${t}`).join('\n')}`);
  if (!apply) console.log('\nChua ghi gi. Chay lai voi --apply' + (isProd ? ' --prod' : '') + ' de ghi.');
}

main()
  .catch((e) => {
    console.error('Loi:', e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
