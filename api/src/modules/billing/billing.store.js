// Doc / ghi goi, don, ky cap credit (rev8). `tx` la transaction client Prisma.
import { grantCredit } from '../wallets/creditLedger.js';
import { recordEarning } from '../wallets/earningLedger.js';
import { FREE_PLAN_CODE } from './lib/billing.js';

const TX = { timeout: 20000 };

/** Tham so cho truyen (platform_settings market.*): ti le nguoi ban nhan, so ngay giu doanh thu. */
export async function loadMarketSettings(db) {
  const rows = await db.platformSetting.findMany({ where: { key: { startsWith: 'market.' } }, select: { key: true, value: true } });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rate = Number(map.get('market.seller_share_rate'));
  const holdDays = Number(map.get('market.earning_hold_days'));
  const minWithdrawal = Number(map.get('market.min_withdrawal_vnd'));
  if (!(rate > 0 && rate <= 1) || !(holdDays >= 0) || !(minWithdrawal > 0)) {
    throw new Error('Thiếu / sai cấu hình market.* trong platform_settings (chạy lại seed).');
  }
  return { sellerShareRate: rate, earningHoldDays: holdDays, minWithdrawalVnd: minWithdrawal };
}

export const DUPLICATE_REFUND_REASON = 'Tự động: mua trùng — phụ huynh đã sở hữu truyện này từ đơn trước, cần hoàn tiền.';
export const UNAVAILABLE_REFUND_REASON = 'Tự động: truyện bị tạm gỡ / gỡ khỏi chợ trong lúc thanh toán — chưa giao truyện, cần hoàn tiền.';

/**
 * Phien ban hien tai cua listing (di theo previous_listing_id ve phia moi nhat: phien ban moi duoc duyet
 * trong luc khach dang thanh toan don cua ban cu). Giong publishing.currentVersion, viet lai de tranh vong import.
 */
async function latestVersion(tx, listing) {
  let current = listing;
  for (let i = 0; i < 20; i += 1) {
    const next = await tx.listing.findFirst({ where: { previousListingId: current.id, status: { in: ['published', 'suspended'] } } });
    if (!next) break;
    current = next;
  }
  return current;
}

/**
 * Giao mot item truyen: quyen doc (entitlement) + bo dem; truyen co gia -> doanh thu nguoi ban
 * (seller_amount_vnd da chot trong don) giu `holdDays` ngay.
 * Da co quyen (mua trung, vd. hai don cho cung duoc tra) -> khong giao lai, khong cong bo dem / doanh
 * thu; don co tien thi tu mo yeu cau hoan tien de Admin tra lai (y tuong tu origin/main).
 */
async function deliverListing(tx, { buyerId, item, now }) {
  const listing = await latestVersion(tx, await tx.listing.findUniqueOrThrow({ where: { id: item.listingId } }));
  const paid = item.unitPriceVnd > 0n;
  const autoRefund = (reason) =>
    paid && tx.refundRequest.upsert({ where: { orderItemId: item.id }, create: { orderItemId: item.id, requesterId: buyerId, reason, createdAt: now }, update: {} });
  const active = await tx.entitlement.findFirst({ where: { parentId: buyerId, listingId: listing.id, revokedAt: null } });
  if (active) {
    await autoRefund(DUPLICATE_REFUND_REASON);
    return;
  }
  // Truyen bi tam go / go han giua luc tao don va luc payOS bao da tra: khong giao (be khong doc duoc, nguoi ban
  // khong duoc cong doanh thu), tu mo yeu cau hoan tien nhu mua trung. Mua lai duoc khi truyen ban lai.
  if (listing.status !== 'published') {
    await autoRefund(UNAVAILABLE_REFUND_REASON);
    return;
  }
  await tx.entitlement.create({ data: { parentId: buyerId, listingId: listing.id, orderItemId: item.id, grantedAt: now } });
  await tx.listing.update({ where: { id: listing.id }, data: paid ? { purchaseCount: { increment: 1 } } : { freeClaimCount: { increment: 1 } } });
  if (paid) {
    await tx.sellerProfile.update({ where: { userId: listing.sellerId }, data: { totalSales: { increment: 1 } } });
    const { earningHoldDays } = await loadMarketSettings(tx);
    await recordEarning(tx, {
      sellerId: listing.sellerId,
      amount: item.sellerAmountVnd,
      orderItemId: item.id,
      availableAt: new Date(now.getTime() + earningHoldDays * 86_400_000),
    });
  }
}

/** Key cong credit cua mot lan mua goi (moi order_item mot lan). */
export const packKey = (orderItemId) => `pack:${orderItemId}`;
/** Key qua dang ky (moi tai khoan mot lan). */
export const welcomeKey = (userId) => `welcome:${userId}`;

async function freePlan(tx) {
  const plan = await tx.plan.findUnique({ where: { code: FREE_PLAN_CODE } });
  if (!plan) throw new Error(`Thiếu gói ${FREE_PLAN_CODE} trong bảng plans (chạy lại seed).`);
  return plan;
}

/**
 * Qua dang ky: tang `FREE.credits` mot lan (dang ky moi, seed). Khong co ky / gia han hang thang.
 * Goi lai khong tang them (key welcome:<userId>); tai khoan cu da tung duoc cap credit (ky Mien phi
 * truoc 2026-12-07) -> khong tang. Tra so du moi, hoac null neu khong tang.
 */
export async function grantWelcomeCredit(tx, parentId) {
  const plan = await freePlan(tx);
  const granted = await tx.walletLedger.findFirst({ where: { userId: parentId, walletType: 'credit', entryType: 'credit_grant' }, select: { id: true } });
  if (granted) return null;
  return grantCredit(tx, { userId: parentId, amount: plan.credits, key: welcomeKey(parentId), refType: 'welcome' });
}

/**
 * Giao mot goi credit: cong `credits` vao vi (key theo order_item, goi lai khong cong trung) va mo quyen Gia
 * dinh lan dau (chi goi co phi). Khong tao dong subscriptions.
 */
async function deliverPack(tx, { buyerId, item, now }) {
  if (item.plan.code === FREE_PLAN_CODE) return; // checkoutPlan chan, phong du lieu cu
  await grantCredit(tx, { userId: buyerId, amount: item.plan.credits, key: packKey(item.id), refType: 'order_item', refId: item.id });
  if (item.unitPriceVnd > 0n) {
    await tx.user.updateMany({ where: { id: buyerId, familyUnlockedAt: null }, data: { familyUnlockedAt: now } });
  }
}

/**
 * payOS xac nhan da nhan tien -> paid va giao hang. Chi tu pending, hoac expired (cron da dong don
 * nhung khach tra o giay cuoi: tien da ve thi van giao). Goi lai / webhook trung -> false.
 * item `plan` -> cong credit cua goi (deliverPack); item `listing` -> quyen doc + doanh thu (deliverListing).
 */
export async function fulfillOrder(tx, orderId, { transactionId = null, now = new Date() } = {}) {
  const { count } = await tx.order.updateMany({
    where: { id: orderId, status: { in: ['pending', 'expired'] } },
    data: { status: 'paid', paidAt: now, payosTransactionId: transactionId },
  });
  if (count !== 1) return false;
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { plan: true } } } });
  for (const item of order.items) {
    if (item.itemType === 'plan' && item.plan) {
      await deliverPack(tx, { buyerId: order.buyerId, item, now });
    } else if (item.itemType === 'listing') {
      await deliverListing(tx, { buyerId: order.buyerId, item, now });
    }
  }
  return true;
}

/** Don het han / bi huy tren payOS: pending -> status moi. */
export async function closeOrder(tx, orderId, status) {
  const { count } = await tx.order.updateMany({ where: { id: orderId, status: 'pending' }, data: { status } });
  return count === 1;
}

/**
 * Cron (worker, dinh ky): dong don qua han. Tu 2026-12-07 khong con cap / het han credit theo ky (goi credit
 * mua mot lan, qua dang ky tang mot lan). Giu ten ham + truong tra ve cho worker.js.
 */
export async function runBillingCycle(prisma, now = new Date()) {
  const { count } = await prisma.order.updateMany({
    where: { status: 'pending', expiresAt: { lt: now } },
    data: { status: 'expired' },
  });
  return { ordersExpired: count };
}
